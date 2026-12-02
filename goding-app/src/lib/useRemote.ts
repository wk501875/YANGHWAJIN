import { useCallback, useEffect, useRef, useState } from 'react';

/** Load data for a screen. Returns the data (or the fallback while loading), a reload function, and any error. */
export function useRemote<T>(load: () => Promise<T>, fallback: T, deps: unknown[] = []): { data: T; reload: () => void; loading: boolean; error: string } {
  const [data, setData] = useState<T>(fallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const run = useCallback(() => {
    const n = ++seq.current;
    setLoading(true);
    load().then((d) => { if (n === seq.current) { setData(d); setError(''); } })
      .catch((e) => { if (n === seq.current) setError(e instanceof Error ? e.message : '불러오지 못했어요.'); })
      .finally(() => { if (n === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  // Coming back to the app (or the network returning) refreshes stale data without a manual reload.
  const last = useRef(Date.now());
  useEffect(() => { last.current = Date.now(); }, [data]);
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible' && Date.now() - last.current > 30000) run(); };
    const online = () => run();
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', online);
    return () => { document.removeEventListener('visibilitychange', again); window.removeEventListener('online', online); };
  }, [run]);
  return { data, reload: run, loading, error };
}
