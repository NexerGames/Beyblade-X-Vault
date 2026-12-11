import { useCallback, useEffect, useRef, useState } from 'react';
import { onInvalidate } from './api';

/** Carga datos y los recarga automáticamente cuando otra acción modifica la base de datos. */
export function useData<T>(loader: () => Promise<T>, deps: unknown[] = []): { data: T | undefined; loading: boolean; error: string | null; reload: () => void } {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const run = useCallback(() => {
    const n = ++seq.current;
    setLoading(true);
    loaderRef
      .current()
      .then((d) => {
        if (n === seq.current) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => n === seq.current && setError(e?.message ?? String(e)))
      .finally(() => n === seq.current && setLoading(false));
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(run, deps);
  useEffect(() => onInvalidate(run), [run]);
  return { data, loading, error, reload: run };
}

export function useDebounced<T>(value: T, ms = 200): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem('bxv:' + key);
      return s ? (JSON.parse(s) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (nv: T) => {
      setV(nv);
      try {
        localStorage.setItem('bxv:' + key, JSON.stringify(nv));
      } catch {
        /* ignorado */
      }
    },
    [key],
  );
  return [v, set];
}
