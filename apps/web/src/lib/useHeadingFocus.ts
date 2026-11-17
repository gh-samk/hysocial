import { useEffect, useRef } from "react";

/** Fokus auf die <h1> (tabindex=-1), wenn sich `step` ändert; nicht beim ersten Rendern. */
export function useHeadingFocus(step: unknown) {
  const ref = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else ref.current?.focus();
  }, [step]);
  return ref;
}
