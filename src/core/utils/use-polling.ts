import { useEffect, useRef } from "react";

export function usePolling(run: () => void, delay: number | null) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (delay === null) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") latest.current();
    }, delay);
    return () => clearInterval(timer);
  }, [delay]);
}
