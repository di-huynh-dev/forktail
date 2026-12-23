import { useMemo, useState } from "react";
import { readViewed, toggleViewed } from "../utils/viewed";

const storageKey = "forktail.viewedFiles";

function load() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function useViewedFiles(key: string, head: string) {
  const [saved, setSaved] = useState(load);
  const viewed = useMemo(() => new Set(readViewed(saved, key, head)), [saved, key, head]);
  const toggle = (path: string) => {
    const next = toggleViewed(load() ?? saved, key, head, path);
    setSaved(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      return;
    }
  };
  return { viewed, toggle };
}
