import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { downloadVerified, isAllowedAssetUrl, SWAP_SCRIPT } from '../electron/updater';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bxv-upd-'));
const fakeExe = Buffer.concat([Buffer.from('MZ'), crypto.randomBytes(300_000)]);
const sha = (b: Buffer) => 'sha256:' + crypto.createHash('sha256').update(b).digest('hex');

function serve(body: Buffer) {
  return new Promise<{ url: string; close: () => void }>((ok) => {
    const s = http.createServer((_q, r) => {
      r.writeHead(200, { 'content-length': body.length });
      r.end(body);
    });
    s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(s.address() as any).port}/x.exe`, close: () => s.close() }));
  });
}

describe('Actualización con un clic', () => {
  it('sólo acepta archivos de las Releases del propio repositorio', () => {
    expect(isAllowedAssetUrl('https://github.com/NexerGames/Beyblade-X-Vault/releases/download/v1.0.2/BeybladeXVault-Portable.exe', 'NexerGames/Beyblade-X-Vault')).toBe(true);
    expect(isAllowedAssetUrl('https://github.com/otro/repo/releases/download/v1/x.exe', 'NexerGames/Beyblade-X-Vault')).toBe(false);
    expect(isAllowedAssetUrl('https://evil.example/NexerGames/Beyblade-X-Vault/releases/download/x.exe', 'NexerGames/Beyblade-X-Vault')).toBe(false);
  });

  it('descarga y comprueba tamaño y huella SHA-256', async () => {
    const srv = await serve(fakeExe);
    const dir = tmpDir();
    try {
      const dest = path.join(dir, 'new.exe');
      const r = await downloadVerified((u) => fetch(u), srv.url, dest, { size: fakeExe.length, digest: sha(fakeExe) });
      expect(r.size).toBe(fakeExe.length);
      expect(fs.readFileSync(dest).equals(fakeExe)).toBe(true);
    } finally {
      srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rechaza un archivo cuya huella no coincide y no deja nada a medias', async () => {
    const srv = await serve(fakeExe);
    const dir = tmpDir();
    try {
      const dest = path.join(dir, 'new.exe');
      await expect(downloadVerified((u) => fetch(u), srv.url, dest, { size: null, digest: sha(Buffer.from('otro')) })).rejects.toThrow(/huella/);
      expect(fs.readdirSync(dir)).toEqual([]);
    } finally {
      srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rechaza algo que no es un ejecutable', async () => {
    const notExe = Buffer.from('<html>no soy un exe</html>');
    const srv = await serve(notExe);
    const dir = tmpDir();
    try {
      await expect(downloadVerified((u) => fetch(u), srv.url, path.join(dir, 'n.exe'), { size: null, digest: null })).rejects.toThrow(/ejecutable/);
    } finally {
      srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'win32')('el script sustituye el archivo cuando se libera y se borra a sí mismo', () => {
    const dir = tmpDir();
    try {
      const oldExe = path.join(dir, 'Beyblade X Vault (mi copia).exe');
      const newExe = path.join(dir, 'nuevo.download');
      fs.writeFileSync(oldExe, 'version vieja');
      fs.writeFileSync(newExe, 'version nueva');
      const script = path.join(dir, 'swap.ps1');
      fs.writeFileSync(script, SWAP_SCRIPT, 'utf8');
      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Old', oldExe, '-New', newExe, '-Relaunch', '0'], { timeout: 30000 });
      expect(fs.readFileSync(oldExe, 'utf8')).toBe('version nueva');
      expect(fs.existsSync(newExe)).toBe(false);
      expect(fs.existsSync(script)).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
