import type { StartView } from "./panel-preferences";

export type Home = "workspace" | "start" | null;

export const openingHome = (startView: StartView, paths: string[]): Home =>
  startView === "workspace" && new Set(paths).size > 1 ? "workspace" : "start";

export const afterRestore = (home: Home, openTabs: number): Home => {
  if (home === "workspace") return home;
  return openTabs ? null : "start";
};
