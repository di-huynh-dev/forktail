import { useCallback, useEffect, useRef } from "react";
import { usePolling } from "./use-polling";

export function useActiveRefresh(refresh: () => Promise<void>, active: boolean, delay: number) {
  const last = useRef<{ refresh: () => Promise<void>; at: number } | null>(null);
  const run = useCallback(() => {
    last.current = { refresh, at: Date.now() };
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!active) return;
    const catchUp = () => {
      if (last.current?.refresh !== refresh || Date.now() - last.current.at >= delay) run();
    };
    catchUp();
    window.addEventListener("focus", catchUp);
    return () => window.removeEventListener("focus", catchUp);
  }, [active, refresh, run, delay]);
  usePolling(run, active ? delay : null);
}
