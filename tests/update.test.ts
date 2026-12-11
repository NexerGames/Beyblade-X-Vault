import { describe, expect, it } from 'vitest';
import { checkForUpdate, semverCmp } from '../src/core/update';
import type { FetchLike } from '../src/core/sync/http';

const release = (tag: string, extra: any = {}) => ({
  tag_name: tag,
  html_url: 'https://github.com/NexerGames/Beyblade-X-Vault/releases/tag/' + tag,
  body: '- Novedad 1\n- Novedad 2',
  published_at: '2027-01-10T10:00:00Z',
  assets: [
    { name: 'BeybladeXVault-Portable.exe', browser_download_url: `https://github.com/NexerGames/Beyblade-X-Vault/releases/download/${tag}/BeybladeXVault-Portable.exe` },
    { name: 'BeybladeXVault-Portable-Folder.zip', browser_download_url: `https://github.com/NexerGames/Beyblade-X-Vault/releases/download/${tag}/BeybladeXVault-Portable-Folder.zip` },
  ],
  ...extra,
});
const fakeFetch = (status: number, body: unknown): FetchLike => async (url) => {
  expect(url).toBe('https://api.github.com/repos/NexerGames/Beyblade-X-Vault/releases/latest');
  return { ok: status < 400, status, text: async () => JSON.stringify(body) };
};
const REPO = 'NexerGames/Beyblade-X-Vault';

describe('Aviso de nuevas versiones (GitHub Releases)', () => {
  it('compara versiones correctamente', () => {
    expect(semverCmp('1.1.0', '1.0.0')).toBeGreaterThan(0);
    expect(semverCmp('1.0.10', '1.0.9')).toBeGreaterThan(0);
    expect(semverCmp('1.0.0', '1.0.0')).toBe(0);
    expect(semverCmp('0.9.9', '1.0.0')).toBeLessThan(0);
  });

  it('detecta una versión nueva y ofrece la descarga directa del .exe y del .zip', async () => {
    const r = await checkForUpdate(fakeFetch(200, release('v1.1.0')), REPO, '1.0.0');
    expect(r).toMatchObject({ status: 'available', newer: true, latest: '1.1.0', notes: '- Novedad 1\n- Novedad 2' });
    expect(r.exeUrl).toMatch(/releases\/download\/v1\.1\.0\/BeybladeXVault-Portable\.exe$/);
    expect(r.zipUrl).toMatch(/BeybladeXVault-Portable-Folder\.zip$/);
  });

  it('no avisa si ya tienes la última versión', async () => {
    expect((await checkForUpdate(fakeFetch(200, release('v1.0.0')), REPO, '1.0.0')).status).toBe('up_to_date');
  });

  it('repositorio privado o sin versiones: no avisa ni falla', async () => {
    expect((await checkForUpdate(fakeFetch(404, { message: 'Not Found' }), REPO, '1.0.0')).status).toBe('unavailable');
  });

  it('sin Internet: no falla', async () => {
    const offline: FetchLike = async () => {
      throw new Error('ENOTFOUND');
    };
    expect((await checkForUpdate(offline, REPO, '1.0.0')).status).toBe('offline');
  });

  it('sin repositorio configurado no hace ninguna petición', async () => {
    const never: FetchLike = async () => {
      throw new Error('no debería llamarse');
    };
    expect((await checkForUpdate(never, '', '1.0.0')).status).toBe('disabled');
  });

  it('ignora enlaces de descarga que no sean de github.com', async () => {
    const evil = release('v2.0.0', { assets: [{ name: 'BeybladeXVault-Portable.exe', browser_download_url: 'https://malicioso.example/virus.exe' }] });
    const r = await checkForUpdate(fakeFetch(200, evil), REPO, '1.0.0');
    expect(r.exeUrl).toBeNull();
    expect(r.pageUrl).toMatch(/^https:\/\/github\.com\//);
  });
});
