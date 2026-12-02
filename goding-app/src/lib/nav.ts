import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

type NavState = { fromHome?: boolean; fromBible?: boolean; sheet?: boolean } | null;

/** Bottom-tab navigation that keeps the back button short.
 * From home a tab is pushed once; between tabs the entry is replaced; tapping home from a tab goes back to
 * the home entry. So from any tab: back → home → back → leave the app. */
export function useTabNav() {
  const nav = useNavigate();
  const loc = useLocation();
  return useCallback((to: string) => {
    window.scrollTo(0, 0);
    if (loc.pathname === to) return;
    const st = loc.state as NavState;
    if (loc.pathname === '/') nav(to, { state: { fromHome: true } });
    else if (to === '/') { if (st?.fromHome) nav(-1); else nav('/', { replace: true }); }
    else nav(to, { replace: true, state: st?.fromHome ? { fromHome: true } : null });
  }, [nav, loc]);
}

/** While `open`, the sheet owns one history entry: the back button closes it instead of leaving the screen. */
export function useBackClose(open: boolean, onClose: () => void) {
  const nav = useNavigate();
  const loc = useLocation();
  const pushed = useRef(false); // we asked for the sheet's history entry
  const landed = useRef(false); // …and the router has actually moved onto it
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (open && !pushed.current) {
      pushed.current = true;
      landed.current = false;
      nav(loc.pathname + loc.search, { state: { ...((loc.state as object) ?? {}), sheet: true } });
    } else if (!open && pushed.current) {
      const wasLanded = landed.current;
      pushed.current = false;
      landed.current = false;
      if (wasLanded && (window.history.state?.usr as NavState)?.sheet) nav(-1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Once on the sheet's entry, leaving it (back button) closes the sheet.
  useEffect(() => {
    if (!pushed.current || !open) return;
    if ((loc.state as NavState)?.sheet) { landed.current = true; return; }
    if (landed.current) { pushed.current = false; landed.current = false; close.current(); }
  }, [loc, open]);
}
