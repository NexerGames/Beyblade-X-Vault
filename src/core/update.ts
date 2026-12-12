/**
 * Aviso de nuevas versiones: consulta la última versión publicada en GitHub Releases.
 * Sólo lee información pública del repositorio; no envía ningún dato del usuario.
 */
import type { FetchLike } from './sync/http';

export const EXE_ASSET = 'BeybladeXVault-Portable.exe';
export const ZIP_ASSET = 'BeybladeXVault-Portable-Folder.zip';

export interface UpdateInfo {
  enabled: boolean;
  status: 'disabled' | 'up_to_date' | 'available' | 'unavailable' | 'offline';
  current: string;
  latest: string | null;
  newer: boolean;
  pageUrl: string | null;
  exeUrl: string | null;
  /** Tamaño y huella "sha256:…" que publica GitHub para el .exe (para comprobar la descarga). */
  exeSize: number | null;
  exeDigest: string | null;
  zipUrl: string | null;
  notes: string | null;
  publishedAt: string | null;
}

export function semverCmp(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => Number(x) || 0);
  const pb = b.split(/[.-]/).map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

export async function checkForUpdate(fetch: FetchLike, repo: string, current: string): Promise<UpdateInfo> {
  const base: UpdateInfo = { enabled: !!repo, status: 'disabled', current, latest: null, newer: false, pageUrl: null, exeUrl: null, exeSize: null, exeDigest: null, zipUrl: null, notes: null, publishedAt: null };
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return base;
  let r;
  try {
    r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { 'User-Agent': 'BeybladeXVault', Accept: 'application/vnd.github+json' } });
  } catch {
    return { ...base, status: 'offline' };
  }
  // 404: repositorio privado o sin versiones publicadas todavía.
  if (!r.ok) return { ...base, status: 'unavailable' };
  let j: any;
  try {
    j = JSON.parse(await r.text());
  } catch {
    return { ...base, status: 'unavailable' };
  }
  const latest = String(j.tag_name ?? '').replace(/^v/i, '') || null;
  const find = (name: string) => (Array.isArray(j.assets) ? j.assets.find((a: any) => a?.name === name) ?? null : null);
  const asset = (name: string) => find(name)?.browser_download_url ?? null;
  const exe = find(EXE_ASSET);
  const safe = (u: unknown) => (typeof u === 'string' && /^https:\/\/github\.com\//.test(u) ? u : null);
  const newer = !!latest && semverCmp(latest, current) > 0;
  return {
    ...base,
    status: newer ? 'available' : 'up_to_date',
    latest,
    newer,
    pageUrl: safe(j.html_url) ?? `https://github.com/${repo}/releases/latest`,
    exeUrl: safe(asset(EXE_ASSET)),
    exeSize: Number.isFinite(exe?.size) ? Number(exe.size) : null,
    exeDigest: typeof exe?.digest === 'string' && /^sha256:[0-9a-f]{64}$/i.test(exe.digest) ? exe.digest : null,
    zipUrl: safe(asset(ZIP_ASSET)),
    notes: typeof j.body === 'string' ? j.body.slice(0, 2000) : null,
    publishedAt: j.published_at ?? null,
  };
}
