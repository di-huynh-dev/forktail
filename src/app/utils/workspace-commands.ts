import type { Command } from "@/core/components/command-palette/CommandPalette";
import type { useI18n } from "@/core/i18n/i18n";
import type { DashboardEditor, DashboardFilter, DashboardRepository } from "@/pages/dashboard/types/dashboard.types";

export type WorkspaceAction = DashboardFilter | "fetch" | "pull";
export type WorkspaceRequest = { id: number; action: WorkspaceAction };

const actions: { action: WorkspaceAction; icon: string }[] = [
  { action: "attention", icon: "triangle-alert" },
  { action: "uncommitted", icon: "square-pen" },
  { action: "behind", icon: "arrow-down-to-line" },
  { action: "pipelines", icon: "workflow" },
  { action: "review", icon: "git-pull-request" },
  { action: "fetch", icon: "refresh-cw" },
  { action: "pull", icon: "arrow-down-to-line" },
];

export function workspaceCommands({
  t,
  shown,
  repositories,
  editors,
  onShow,
  onRequest,
  onEditor,
  onTerminal,
}: {
  t: ReturnType<typeof useI18n>["t"];
  shown: boolean;
  repositories: DashboardRepository[];
  editors: DashboardEditor[];
  onShow: () => void;
  onRequest: (action: WorkspaceAction) => void;
  onEditor: (path: string, editor: DashboardEditor) => void;
  onTerminal: (path: string) => void;
}): Command[] {
  const group = t("dashboard.title");
  const needsProjects = { group, disabled: !repositories.length, disabledReason: t("dashboard.none") };
  const chooseProject = (id: string, icon: string, run: (path: string) => void) => ({
    placeholder: t("dashboard.search"),
    empty: t("dashboard.none"),
    run: () => {},
    items: () =>
      repositories.map(({ path, name }) => ({
        id: `${id}:${path}`,
        label: name,
        detail: path,
        search: path,
        icon,
        run: () => run(path),
      })),
  });
  return [
    ...(shown ? [] : [{ id: "workspace", label: t("dashboard.command.open"), group, icon: "house", run: onShow }]),
    ...actions.map(({ action, icon }) => ({
      ...needsProjects,
      id: `workspace-${action}`,
      label: t(`dashboard.command.${action}`),
      icon,
      run: () => onRequest(action),
    })),
    ...editors.map((editor) => ({
      ...needsProjects,
      ...(editor.found
        ? {}
        : { disabled: true, disabledReason: t("dashboard.openInMissing", { editor: editor.name }) }),
      ...chooseProject(`workspace-editor-${editor.id}`, "code-xml", (path) => onEditor(path, editor)),
      id: `workspace-editor-${editor.id}`,
      label: t("dashboard.command.openIn", { editor: editor.name }),
      icon: "code-xml",
    })),
    {
      ...needsProjects,
      ...chooseProject("workspace-terminal", "terminal", onTerminal),
      id: "workspace-terminal",
      label: t("dashboard.command.openTerminal"),
      icon: "terminal",
    },
  ];
}
