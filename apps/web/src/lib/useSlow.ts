import { useEffect, useState } from "react";

/** Wird erst nach `ms` wahr, solange `active` gilt: kurze Ladezeiten zeigen keinen Ladehinweis (kein Flackern). */
export function useSlow(active: boolean, ms = 300) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return setSlow(false);
    const id = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(id);
  }, [active, ms]);
  return slow;
}
