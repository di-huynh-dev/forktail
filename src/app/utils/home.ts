import type { StartView } from "./panel-preferences";

export type Home = "workspace" | "start" | "reviews" | null;

export const openingHome = (startView: StartView, paths: string[]): Home =>
  startView === "workspace" && new Set(paths).size > 1 ? "workspace" : "start";

export const afterRestore = (home: Home, openTabs: number): Home => {
  if (home === "workspace" || home === "reviews") return home;
  return openTabs ? null : "start";
};

export const toggledHome = (home: Home, repositoryOpen: boolean): Home =>
  home === "workspace" && repositoryOpen ? null : "workspace";

export const leftReviews = (before: Home, repositoryOpen: boolean): Home =>
  before === "reviews" || (before === null && !repositoryOpen) ? "workspace" : before;

export const workspaceShortcut = (
  {
    metaKey,
    ctrlKey,
    altKey,
    shiftKey,
    key,
  }: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "key">,
  mac: boolean,
) => (mac ? metaKey && !ctrlKey : ctrlKey && !metaKey) && shiftKey && !altKey && key.toLowerCase() === "h";
