export type StartView = "workspace" | "repository";
export type PanelPreferences = {
  startView: StartView;
  commitPanelInMenu: boolean;
  compactGraph: boolean;
  singleRowHeader: boolean;
  groupWorktreeTabs: boolean;
};
export const defaultPanelPreferences: PanelPreferences = {
  startView: "workspace",
  commitPanelInMenu: false,
  compactGraph: false,
  singleRowHeader: true,
  groupWorktreeTabs: true,
};

export function readPanelPreferences(value: string | null): PanelPreferences {
  try {
    const saved = JSON.parse(value ?? "null");
    return {
      startView: saved?.startView === "repository" ? "repository" : "workspace",
      commitPanelInMenu: typeof saved?.commitPanelInMenu === "boolean" ? saved.commitPanelInMenu : false,
      compactGraph: saved?.compactGraph === true,
      singleRowHeader: saved?.singleRowHeader !== false,
      groupWorktreeTabs: saved?.groupWorktreeTabs !== false,
    };
  } catch {
    return defaultPanelPreferences;
  }
}
