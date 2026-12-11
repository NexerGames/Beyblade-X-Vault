/** Acceso HTTP con límites de cortesía, reintentos y tiempo máximo. */

export interface HttpResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}
export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal; method?: string }) => Promise<HttpResponse>;

export const USER_AGENT = 'BeybladeXVault/1.0 (aplicacion personal de coleccion; sincronizacion manual de catalogo)';

export interface SourceContext {
  fetch: FetchLike;
  /** Pausa entre peticiones a la misma fuente (ms). */
  delayMs: number;
  progress?: (msg: string) => void;
  signal?: AbortSignal;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function getText(ctx: SourceContext, url: string, opts: { retries?: number; timeoutMs?: number } = {}): Promise<string> {
  const retries = opts.retries ?? 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (ctx.signal?.aborted) throw new Error('Cancelado');
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), opts.timeoutMs ?? 25000);
    const onAbort = () => ac.abort();
    ctx.signal?.addEventListener('abort', onAbort);
    try {
      const res = await ctx.fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, text/html;q=0.9' }, signal: ac.signal });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { fatal: true });
      const t = await res.text();
      if (ctx.delayMs) await sleep(ctx.delayMs);
      return t;
    } catch (e: any) {
      lastErr = e;
      if (e?.fatal || ctx.signal?.aborted) break;
      await sleep(800 * (attempt + 1));
    } finally {
      clearTimeout(timer);
      ctx.signal?.removeEventListener('abort', onAbort);
    }
  }
  const msg = (lastErr as Error)?.name === 'AbortError' ? 'Tiempo de espera agotado' : (lastErr as Error)?.message ?? String(lastErr);
  throw new Error(msg);
}

export async function getJson(ctx: SourceContext, url: string): Promise<any> {
  const t = await getText(ctx, url);
  try {
    return JSON.parse(t);
  } catch {
    throw new Error('Respuesta no válida (no es JSON). La fuente puede estar bloqueando el acceso automático.');
  }
}

/** Comprueba la conexión a Internet contra un host de la fuente. */
export async function checkOnline(fetchFn: FetchLike, urls: string[]): Promise<boolean> {
  for (const u of urls) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 8000);
    try {
      const r = await fetchFn(u, { headers: { 'User-Agent': USER_AGENT }, signal: ac.signal, method: 'HEAD' });
      if (r.status > 0) return true;
    } catch {
      /* siguiente */
    } finally {
      clearTimeout(t);
    }
  }
  return false;
}
