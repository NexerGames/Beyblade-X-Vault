/**
 * Actualización con un clic (sólo la versión portable .exe).
 *
 * 1. Descarga el .exe de la última versión publicada en GitHub Releases del propio proyecto
 *    (nunca de otra dirección) a un archivo temporal junto al .exe actual.
 * 2. Comprueba el tamaño y la huella SHA-256 que publica GitHub para ese archivo.
 * 3. Al reiniciar, un pequeño script de PowerShell espera a que la app se cierre, sustituye el
 *    .exe y lo vuelve a abrir. Los datos (colección, copias) no están en el .exe y no se tocan.
 *
 * Este módulo no depende de Electron para poder probarlo.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export interface DownloadExpect {
  size: number | null;
  /** "sha256:<hex>" tal y como lo publica GitHub en cada archivo de una Release. */
  digest: string | null;
}

/** Sólo se descargan archivos de las Releases del repositorio configurado. */
export function isAllowedAssetUrl(url: string, repo: string) {
  return url.startsWith(`https://github.com/${repo}/releases/download/`);
}

export async function downloadVerified(
  fetchFn: (url: string) => Promise<Response>,
  url: string,
  dest: string,
  expect: DownloadExpect,
  onProgress?: (done: number, total: number | null) => void,
): Promise<{ size: number; sha256: string }> {
  const res = await fetchFn(url);
  if (!res.ok || !res.body) throw new Error(`Descarga fallida (HTTP ${res.status})`);
  const total = expect.size ?? (Number(res.headers.get('content-length')) || null);
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  const hash = crypto.createHash('sha256');
  let done = 0;
  let lastReport = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      hash.update(value);
      done += value.byteLength;
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      if (onProgress && Date.now() - lastReport > 150) {
        lastReport = Date.now();
        onProgress(done, total);
      }
    }
    await new Promise<void>((ok, ko) => out.end((e?: Error | null) => (e ? ko(e) : ok())));
  } catch (e) {
    out.destroy();
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  const sha256 = hash.digest('hex');
  const fail = (msg: string) => {
    fs.rmSync(tmp, { force: true });
    throw new Error(msg);
  };
  if (expect.size != null && done !== expect.size) fail('El archivo descargado no tiene el tamaño esperado');
  if (expect.digest) {
    const m = /^sha256:([0-9a-f]{64})$/i.exec(expect.digest);
    if (m && m[1].toLowerCase() !== sha256) fail('La huella del archivo descargado no coincide con la publicada en GitHub');
  }
  // Un .exe de Windows empieza por "MZ".
  const head = Buffer.alloc(2);
  const fd = fs.openSync(tmp, 'r');
  fs.readSync(fd, head, 0, 2, 0);
  fs.closeSync(fd);
  if (head.toString('latin1') !== 'MZ') fail('El archivo descargado no es un ejecutable válido');
  fs.rmSync(dest, { force: true });
  fs.renameSync(tmp, dest);
  onProgress?.(done, total);
  return { size: done, sha256 };
}

/** Script que espera a que se libere el .exe, lo sustituye y (opcionalmente) lo vuelve a abrir. */
export const SWAP_SCRIPT = `param([string]$Old, [string]$New, [string]$Relaunch = '1')
$ErrorActionPreference = 'Stop'
for ($i = 0; $i -lt 120; $i++) {
  try {
    Move-Item -LiteralPath $New -Destination $Old -Force
    if ($Relaunch -eq '1') { Start-Process -FilePath $Old }
    break
  } catch { Start-Sleep -Milliseconds 500 }
}
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
`;

/** Lanza el script de sustitución en segundo plano (sigue vivo cuando la app se cierra). */
export function scheduleSwap(oldExe: string, newExe: string, relaunch = true) {
  const script = path.join(os.tmpdir(), `bxv-update-${process.pid}-${Date.now()}.ps1`);
  fs.writeFileSync(script, SWAP_SCRIPT, 'utf8');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Old', oldExe, '-New', newExe, '-Relaunch', relaunch ? '1' : '0'],
    { detached: true, stdio: 'ignore', windowsHide: true },
  );
  child.unref();
  return script;
}
