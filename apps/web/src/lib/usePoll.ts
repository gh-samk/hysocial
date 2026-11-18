import { useEffect, useRef } from "react";
import { POLL_MS } from "./media.ts";

/** Ruft fn alle paar Sekunden auf, solange active gilt; ein versteckter Tab fragt nicht an. Fehler ignoriert fn selbst. */
export function usePoll(active: boolean, fn: () => Promise<void>, ms = POLL_MS) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!document.hidden) await latest.current().catch(() => undefined);
      if (!stopped) timer = setTimeout(tick, ms);
    };
    timer = setTimeout(tick, ms);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, ms]);
}
