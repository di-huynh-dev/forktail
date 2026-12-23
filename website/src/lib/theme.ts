import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export type Theme = "light" | "dark";

const KEY = "forktail.theme";
const PAGE_COLOR: Record<Theme, string> = { light: "#edf4f3", dark: "#061e28" };
const listeners = new Set<() => void>();
const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)");
const systemTheme = (): Theme => (systemDark().matches ? "dark" : "light");
const current = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function saved(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function save(theme: Theme) {
  try {
    if (theme === systemTheme()) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    return;
  }
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = PAGE_COLOR[theme];
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    follow();
    systemDark().addEventListener("change", follow);
    window.addEventListener("storage", follow);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    systemDark().removeEventListener("change", follow);
    window.removeEventListener("storage", follow);
  };
}

function follow() {
  apply(saved() ?? systemTheme());
}

export function useTheme() {
  return useSyncExternalStore<Theme>(subscribe, current, () => "light");
}

export function changeTheme(theme: Theme, origin: DOMRect) {
  save(theme);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still || !document.startViewTransition) {
    apply(theme);
    return;
  }
  const x = origin.left + origin.width / 2;
  const y = origin.top + origin.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.dataset.switching = "";
  const transition = document.startViewTransition(() => flushSync(() => apply(theme)));
  transition.ready
    .then(() =>
      root.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 520, easing: "cubic-bezier(0.3, 0, 0.1, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => undefined);
  void transition.finished.finally(() => delete root.dataset.switching);
}
