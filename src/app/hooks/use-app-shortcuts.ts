import { type Dispatch, type SetStateAction, useEffect, useRef } from "react";
import { modifierKey } from "@/core/components/command-palette/CommandPalette";
import { listen } from "@tauri-apps/api/event";
import { showToast } from "@/core/components/feedback/Toasts";
import { groupShortcut, isGrouped, type RepoGroups } from "@/pages/repositories/utils/repo-groups";
import { workspaceShortcut } from "../utils/home";
import type { RepositoryTab, RepositoryTabsState } from "@/pages/repositories/utils/repository-session";

export function useAppShortcuts({
  busy,
  showOpen,
  session,
  setShowOpen,
  toggleWorkspace,
  closeTab,
  desktop,
  refreshRepository,
  tabs,
  activate,
  groups,
  switchGroup,
}: {
  busy: boolean;
  showOpen: boolean;
  session: RepositoryTabsState;
  setShowOpen: Dispatch<SetStateAction<boolean>>;
  toggleWorkspace: () => void;
  closeTab: (path: string, confirmed?: boolean) => void;
  desktop: boolean;
  refreshRepository: (path: string) => void;
  tabs: RepositoryTab[];
  activate: (path: string) => void;
  groups: RepoGroups;
  switchGroup: (id: string | null) => Promise<void>;
}) {
  /** ⌘W / Ctrl+W: closes the active tab; closing the last one shows the repository picker. */
  const closeActiveTab = useRef(() => {});
  closeActiveTab.current = () => {
    if (busy || document.querySelector("dialog[open]")) return;
    if (showOpen) {
      if (session.activePath) setShowOpen(false);
      return;
    }
    if (session.activePath) closeTab(session.activePath);
  };
  useEffect(() => {
    // On macOS the app menu owns ⌘W and forwards it as an event; elsewhere the webview gets Ctrl+W.
    const keys = (event: KeyboardEvent) => {
      if (
        modifierKey === "⌘" ||
        !event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "w"
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      closeActiveTab.current();
    };
    window.addEventListener("keydown", keys, true);
    if (!desktop) return () => window.removeEventListener("keydown", keys, true);
    let active = true,
      stop: (() => void) | undefined;
    void listen("close-tab", () => closeActiveTab.current())
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      })
      .catch((error) => showToast({ text: String(error), error: true }));
    return () => {
      active = false;
      stop?.();
      window.removeEventListener("keydown", keys, true);
    };
  }, [desktop]);
  const toggle = useRef(toggleWorkspace);
  toggle.current = toggleWorkspace;
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !workspaceShortcut(event, modifierKey === "⌘")) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !document.querySelector("dialog[open]")) toggle.current();
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, []);
  useEffect(() => {
    // ⌘N / Ctrl+N: opens the repository picker as a new tab. Preventing the default also stops WebView2 from opening a new window on Windows.
    const keys = (event: KeyboardEvent) => {
      const mac = modifierKey === "⌘";
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        (mac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "n"
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      if (busy || event.repeat || document.querySelector("dialog[open]")) return;
      setShowOpen(true);
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [busy, setShowOpen]);
  useEffect(() => {
    // A Windows console stealing focus can trigger another refresh as soon as it closes.
    const windows = navigator.platform.startsWith("Win");
    let lastFocusRefresh = -Infinity;
    const refresh = () => {
      if (!session.activePath || showOpen) return;
      const now = performance.now();
      if (windows && now - lastFocusRefresh < 1500) return;
      lastFocusRefresh = now;
      refreshRepository(session.activePath);
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [session.activePath, showOpen, refreshRepository]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (
        busy ||
        !session.tabs.length ||
        event.defaultPrevented ||
        !event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof Element && event.target.closest("dialog[open]"))
      )
        return;
      const backwards = event.key === "PageUp" || (event.key === "Tab" && event.shiftKey);
      if (!["Tab", "PageUp", "PageDown"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const cycle = tabs.length ? tabs : session.tabs;
      const index = cycle.findIndex((tab) => tab.repository.path === session.activePath);
      activate(cycle[(index + (backwards ? -1 : 1) + cycle.length) % cycle.length].repository.path);
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [busy, session, groups]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const index = groupShortcut(event);
      if (index === null || busy || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (
        index > groups.groups.length ||
        (index === groups.groups.length && !session.tabs.some((tab) => !isGrouped(groups, tab.repository.path)))
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      void switchGroup(groups.groups[index]?.id ?? null);
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [busy, session, groups]);
}
