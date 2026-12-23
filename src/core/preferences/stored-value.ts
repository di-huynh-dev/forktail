import { useSyncExternalStore } from "react";

export function storedValue<T extends object>(storageKey: string, read: (raw: string | null) => T) {
  let value: T | null = null;
  const listeners = new Set<() => void>();
  const get = (): T => {
    if (value) return value;
    try {
      value = read(localStorage.getItem(storageKey));
    } catch {
      value = read(null);
    }
    return value;
  };
  const update = (change: (value: T) => T) => {
    const before = get();
    const next = change(before);
    if (next === before) return;
    value = next;
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      value = next;
    }
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return { get, update, use: () => useSyncExternalStore(subscribe, get, get) };
}

export function readRecord(raw: string | null): [string, unknown][] {
  try {
    const saved: unknown = JSON.parse(raw ?? "null");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? Object.entries(saved) : [];
  } catch {
    return [];
  }
}

export function moveRepositoryKeys<T>(record: Record<string, T>, from: string, to: string): Record<string, T> {
  const slashes = (path: string) => path.replace(/\\/g, "/").replace(/\/+$/, "");
  const [old, next] = [slashes(from), slashes(to)];
  return Object.fromEntries(
    Object.entries(record).map(([repository, value]) => [
      repository === old || repository.startsWith(`${old}/`) ? next + repository.slice(old.length) : repository,
      value,
    ]),
  );
}
