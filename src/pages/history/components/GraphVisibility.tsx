import { useI18n } from "@/core/i18n/i18n";
import { useEffect, useRef } from "react";
import type { MenuOptions } from "@tauri-apps/api/menu";
import { branchVisibilityKeys, type GraphVisibility } from "@/core/git/graph";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { GitRef } from "@/core/types/git.types";

// Tag and stash visibility join the column menu, so the gear and a right-click on the headings offer the same choices.
export function graphViewMenuItems(
  visibility: GraphVisibility,
  onChange: (value: GraphVisibility) => void,
  t: (key: string) => string,
  onSettings?: () => void,
): NonNullable<MenuOptions["items"]> {
  return [
    { item: "Separator" as const },
    {
      id: "show-tags",
      text: t("graph.showAllTags"),
      checked: visibility.tags,
      action: () => onChange({ ...visibility, tags: !visibility.tags }),
    },
    {
      id: "show-stashes",
      text: t("graph.showAllStashes"),
      checked: visibility.stashes,
      action: () => onChange({ ...visibility, stashes: !visibility.stashes }),
    },
    ...(onSettings
      ? [
          { item: "Separator" as const },
          { id: "graph-settings", text: t("graph.openGraphSettings"), action: onSettings },
        ]
      : []),
  ];
}

// Lists what is hidden from the graph so it can be shown again without hunting for it in the sidebar.
export function HiddenRefs({
  visibility,
  refs,
  onChange,
}: {
  visibility: GraphVisibility;
  refs: readonly GitRef[];
  onChange: (value: GraphVisibility) => void;
}) {
  const { t } = useI18n();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const hidden = visibility.hiddenBranches ?? [];
  const branches = refs.filter(
    (reference) =>
      (reference.kind === "local" || reference.kind === "remote") &&
      hidden.includes(`${reference.kind}:${reference.name}`),
  );
  const count = branches.length + (visibility.tags ? 0 : 1) + (visibility.stashes ? 0 : 1);
  if (!count) return null;
  const show = (kind: "local" | "remote", name: string) => {
    const keys = branchVisibilityKeys(kind, [name], refs);
    onChange({ ...visibility, hiddenBranches: hidden.filter((key) => !keys.includes(key)) });
  };
  const label = t("graph.hiddenRefsCount", { count });
  return (
    <details
      ref={menu}
      className="graph-options hidden-refs"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          menu.current!.open = false;
          menu.current?.querySelector<HTMLElement>("summary")?.focus();
        }
      }}
    >
      <summary aria-label={label} title={label}>
        <Icon name="eye-off" size={14} />
        <span>{count}</span>
      </summary>
      <fieldset aria-label={t("graph.hiddenRefs")}>
        <legend>{t("graph.hiddenRefs")}</legend>
        <ul>
          {!visibility.tags && (
            <li>
              <Icon name="tag" size={14} />
              <span>{t("graph.hiddenTags")}</span>
              <button
                type="button"
                className="icon-button"
                aria-label={t("graph.showAllTags")}
                title={t("graph.showAllTags")}
                onClick={() => onChange({ ...visibility, tags: true })}
              >
                <Icon name="eye" size={14} />
              </button>
            </li>
          )}
          {!visibility.stashes && (
            <li>
              <Icon name="archive" size={14} />
              <span>{t("graph.hiddenStashes")}</span>
              <button
                type="button"
                className="icon-button"
                aria-label={t("graph.showAllStashes")}
                title={t("graph.showAllStashes")}
                onClick={() => onChange({ ...visibility, stashes: true })}
              >
                <Icon name="eye" size={14} />
              </button>
            </li>
          )}
          {branches.map((reference) => (
            <li key={`${reference.kind}:${reference.name}`}>
              <Icon name={reference.kind === "local" ? "git-branch" : "cloud"} size={14} />
              <span title={reference.name}>{reference.name}</span>
              <button
                type="button"
                className="icon-button"
                aria-label={t("sidebar.showBranch", { name: reference.name })}
                title={t("sidebar.showBranch", { name: reference.name })}
                onClick={() => show(reference.kind as "local" | "remote", reference.name)}
              >
                <Icon name="eye" size={14} />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="hidden-refs-show-all"
          onClick={() => {
            onChange({ ...visibility, tags: true, stashes: true, hiddenBranches: [] });
            menu.current!.open = false;
          }}
        >
          {t("graph.showAllHidden")}
        </button>
      </fieldset>
    </details>
  );
}
