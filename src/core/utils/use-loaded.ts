import { useEffect, useEffectEvent, useState } from "react";

export type Loaded<T> = { key: string; value: T | null; error: unknown };

export function useLoaded<T>(key: string | null, load: () => Promise<T>): Loaded<T> | null {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const start = useEffectEvent(load);
  useEffect(() => {
    if (key === null) return;
    let active = true;
    start().then(
      (value) => active && setLoaded({ key, value, error: null }),
      (error) => active && setLoaded({ key, value: null, error }),
    );
    return () => {
      active = false;
    };
  }, [key]);
  return loaded?.key === key ? loaded : null;
}
