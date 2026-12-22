import { useEffect, useRef } from "react";

export function usePolling(run: () => void, delay: number) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") latest.current();
    }, delay);
    return () => clearInterval(timer);
  }, [delay]);
}
