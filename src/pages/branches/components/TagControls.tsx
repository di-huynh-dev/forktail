import { useState, type MouseEvent } from "react";
import { Menu, type MenuOptions } from "@tauri-apps/api/menu";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { toWindowPoint } from "@/core/utils/zoom";
import type { Command } from "@/core/components/command-palette/CommandPalette";
import { useI18n } from "@/core/i18n/i18n";
import { showToast } from "@/core/components/feedback/Toasts";
import "@/core/components/dialog/RepositoryDialogs.css";
import type { History } from "@/core/types/git.types";
import { DeleteTagDialog, PushTagsDialog, TagDialog, type DialogProps, type TagRequest } from "./TagDialogs";

export default function useTags({
  repositoryPath,
  history,
  disabled,
  operation,
  busy,
  onBusyChange,
  onRefresh,
  onReveal,
  onCheckout,
}: {
  repositoryPath: string;
  history: History | null;
  disabled: boolean;
  operation: { current: boolean };
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onRefresh: () => void;
  onReveal: (commit: string) => void;
  onCheckout: (name: string) => void;
}) {
  const { t } = useI18n();
  const [request, setRequest] = useState<TagRequest | null>(null);
  const tags = history?.refs.filter((reference) => reference.kind === "tag") ?? [];
  // The graph loads a commit beyond its page by itself; with everything loaded, a missing one is on a hidden branch.
  const reveal = (name: string) => {
    const tag = tags.find((reference) => reference.name === name);
    if (!tag) return;
    if (history?.hasMore || history?.commits.some((commit) => commit.id === tag.target)) onReveal(tag.target);
    else showToast({ text: t("tag.revealNotInGraph", { name }) });
  };
  const menuItems = (name: string): NonNullable<MenuOptions["items"]> => {
    const annotated = tags.find((reference) => reference.name === name)?.annotated;
    return [
      { id: "reveal-tag", text: t("tag.menu.reveal"), action: () => reveal(name) },
      { id: "checkout-tag", text: t("tag.menu.checkout"), enabled: !disabled, action: () => onCheckout(name) },
      { item: "Separator" },
      {
        id: "edit-tag",
        text: t(annotated ? "tag.menu.editMessage" : "tag.menu.annotate"),
        enabled: !disabled,
        action: () => setRequest({ action: "edit", name }),
      },
      {
        id: "push-tag",
        text: t("tag.menu.push"),
        enabled: !disabled,
        action: () => setRequest({ action: "push", name }),
      },
      {
        id: "push-all-tags",
        text: t("tag.menu.pushAll"),
        enabled: !disabled,
        action: () => setRequest({ action: "push", name: null }),
      },
      { item: "Separator" },
      {
        id: "delete-tag",
        text: t("tag.menu.delete"),
        enabled: !disabled,
        action: () => setRequest({ action: "delete", name }),
      },
    ];
  };
  const popup = (items: NonNullable<MenuOptions["items"]>, x: number, y: number) =>
    void Menu.new({ items })
      .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(x, y))))
      .catch((cause) => showToast({ text: String(cause), error: true }));
  const props: DialogProps = {
    repositoryPath,
    busy,
    operation,
    onBusyChange,
    onRefresh,
    onClose: () => setRequest(null),
  };
  const commands: Command[] = [
    {
      id: "push-all-tags",
      label: t("tag.menu.pushAll"),
      icon: "tag",
      disabled: disabled || !tags.length,
      run: () => setRequest({ action: "push", name: null }),
    },
  ];
  return {
    create: (commit: string) => {
      if (!disabled) setRequest({ action: "create", commit });
    },
    edit: (name: string) => {
      if (!disabled) setRequest({ action: "edit", name });
    },
    remove: (name: string) => {
      if (!disabled) setRequest({ action: "delete", name });
    },
    reveal,
    commands,
    showMenu: (name: string, x: number, y: number) => popup(menuItems(name), x, y),
    showSectionMenu: (event: MouseEvent) => {
      event.preventDefault();
      popup(
        [
          {
            id: "push-all-tags",
            text: t("tag.menu.pushAll"),
            enabled: !disabled && tags.length > 0,
            action: () => setRequest({ action: "push", name: null }),
          },
        ],
        event.clientX,
        event.clientY,
      );
    },
    dialog:
      request === null ? null : request.action === "create" || request.action === "edit" ? (
        <TagDialog key={JSON.stringify(request)} request={request} {...props} />
      ) : request.action === "push" ? (
        <PushTagsDialog name={request.name} count={tags.length} {...props} />
      ) : (
        <DeleteTagDialog
          name={request.name}
          target={tags.find((reference) => reference.name === request.name)?.target ?? null}
          {...props}
        />
      ),
  };
}
