import { useCallback, useEffect, useState } from 'react';

/** A text field that survives switching tabs and reloads (kept for the browser session). Clear it after sending. */
export function useDraft(key: string, initial = ''): [string, (v: string) => void, () => void] {
  const k = `draft:${key}`;
  const [value, setValue] = useState<string>(() => { try { return sessionStorage.getItem(k) ?? initial; } catch { return initial; } });
  useEffect(() => {
    try { if (value) sessionStorage.setItem(k, value); else sessionStorage.removeItem(k); } catch { /* storage blocked: draft stays in memory */ }
  }, [k, value]);
  const clear = useCallback(() => setValue(''), []);
  return [value, setValue, clear];
}
