import { Menu } from "@tauri-apps/api/menu";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import type { useI18n } from "@/core/i18n/i18n";
import { toWindowPoint } from "@/core/utils/zoom";
import type { DashboardEditor, DashboardRow, RowActions } from "../types/dashboard.types";

type Entry = { id: string; text: string; enabled?: boolean; action: () => void } | { item: "Separator" };
const separator: Entry = { item: "Separator" };

export function rowMenuItems(
  { path, status, fetching }: DashboardRow,
  editors: DashboardEditor[],
  actions: RowActions,
  t: ReturnType<typeof useI18n>["t"],
): Entry[] {
  const manage: Entry[] = [
    { id: "copy-path", text: t("repository.copyPath"), action: () => actions.onCopyPath(path) },
    separator,
    { id: "remove", text: t("dashboard.remove"), action: () => actions.onRemove(path) },
  ];
  if (status?.problem)
    return [
      ...(status.problem === "missing"
        ? [{ id: "locate", text: t("dashboard.locate"), action: () => actions.onLocate(path) }]
        : []),
      ...manage,
    ];
  return [
    { id: "open", text: t("common.open"), action: () => actions.onOpen(path) },
    separator,
    ...editors.map((editor) => ({
      id: `editor-${editor.id}`,
      text: t(editor.found ? "dashboard.openIn" : "dashboard.openInMissing", { editor: editor.name }),
      enabled: editor.found,
      action: () => actions.onEditor(path, editor),
    })),
    { id: "terminal", text: t("dashboard.openTerminal"), action: () => actions.onTerminal(path) },
    separator,
    {
      id: "fetch",
      text: t("dashboard.fetch"),
      enabled: !fetching && !status?.bare,
      action: () => actions.onFetch([path]),
    },
    ...manage,
  ];
}

export function popUp(items: Entry[], left: number, top: number) {
  void Menu.new({ items })
    .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(left, top))))
    .catch(() => {});
}
