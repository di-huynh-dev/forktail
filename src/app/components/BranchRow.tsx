import type { CSSProperties, Dispatch, MouseEvent, SetStateAction } from "react";
import type { useBranchMenus } from "@/app/hooks/use-branch-menus";
import CopyButton from "@/core/components/button/CopyButton";
import { GraphVisibilityButton, Icon } from "@/core/components/icon/WorkspaceControls";
import { branchColorIndex, branchVisibilityKeys, remoteBranchName, type GraphVisibility } from "@/core/git/graph";
import { useI18n } from "@/core/i18n/i18n";
import type { GitRef } from "@/core/types/git.types";
import { modifierKey } from "@/core/utils/keyboard";
import type { BranchRequest } from "@/pages/branches/components/BranchDialog";
import type { BranchKey } from "@/pages/branches/types/branches.types";
import { branchAge } from "@/pages/branches/utils/branch-age";

export function BranchRow({
  kind,
  reference,
  label,
  depth,
  pinnedGroup = false,
  pinned,
  onPin,
  refs,
  clock,
  visibility,
  setVisibility,
  showBranchMenu,
  pickedBranches,
  setPickedBranches,
  branchDrag,
  mergeDisabled,
  disabled,
  setBranchRequest,
  checkoutReference,
  branchTargets,
  canDelete,
  setDeleteBranches,
  onSelect,
}: {
  kind: "local" | "remote";
  reference: GitRef;
  label: string;
  depth: number;
  pinnedGroup?: boolean;
  pinned: boolean;
  onPin: () => void;
  refs: GitRef[];
  clock: number;
  visibility: GraphVisibility;
  setVisibility: Dispatch<SetStateAction<GraphVisibility>>;
  showBranchMenu: (event: MouseEvent, kind: "local" | "remote", name: string) => void;
  pickedBranches: BranchKey[];
  setPickedBranches: Dispatch<SetStateAction<BranchKey[]>>;
  branchDrag: ReturnType<typeof useBranchMenus>["branchDrag"];
  mergeDisabled: boolean;
  disabled: boolean;
  setBranchRequest: Dispatch<SetStateAction<BranchRequest | null>>;
  checkoutReference: (reference: GitRef) => Promise<void>;
  branchTargets: (key: BranchKey) => BranchKey[];
  canDelete: (keys: BranchKey[]) => boolean;
  setDeleteBranches: Dispatch<SetStateAction<BranchKey[] | null>>;
  onSelect: (reference: GitRef) => void;
}) {
  const { t, locale } = useI18n();
  const key: BranchKey = `${kind}:${reference.name}`;
  const age = branchAge(reference.committedAt, locale, clock);
  return (
    <div
      onContextMenu={(event) => showBranchMenu(event, kind, reference.name)}
      data-merge-target={kind === "local" && reference.current ? "" : undefined}
      data-graph-hidden={visibility.hiddenBranches?.includes(key) || undefined}
      className={`reference-row ${reference.current ? "sidebar-selected" : ""}${pickedBranches.includes(key) ? " branch-picked" : ""}`}
      style={
        {
          "--lane": `var(--lane-${branchColorIndex(kind === "remote" ? remoteBranchName(reference.name) : reference.name)})`,
          "--ref-depth": depth,
        } as CSSProperties
      }
    >
      <button
        {...branchDrag(kind, reference.name)}
        className={`sidebar-row${mergeDisabled || reference.current ? "" : " ref-draggable"}`}
        disabled={disabled || (kind === "remote" && reference.name.endsWith("/HEAD"))}
        title={[
          t("sidebar.lastCommit", {
            date: age?.date ?? t("sidebar.lastCommitUnknown"),
            sha: reference.target.slice(0, 8),
          }),
          t("sidebar.multiSelectHint", { modifier: modifierKey }) +
            (reference.current ? "" : t("graph.ref.doubleClickSuffix")),
        ].join("\n")}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey)
            setPickedBranches((picked) =>
              picked.includes(key) ? picked.filter((entry) => entry !== key) : [...picked, key],
            );
          // A mouse click shows the branch tip so a double-click can check it out without a dialog in the way; the keyboard keeps the dialog.
          else if (event.detail === 0) {
            setPickedBranches([]);
            setBranchRequest({ action: "checkout", kind, name: reference.name });
          } else if (event.detail === 1) {
            setPickedBranches([]);
            onSelect(reference);
          }
        }}
        onDoubleClick={(event) => {
          if (event.metaKey || event.ctrlKey) return;
          // The backend reuses a local branch of the same name only when it tracks this remote branch.
          void checkoutReference(reference);
        }}
        onKeyDown={(event) => {
          const targets = branchTargets(key);
          if ((event.key === "Delete" || event.key === "Backspace") && canDelete(targets)) {
            event.preventDefault();
            setDeleteBranches(targets);
          }
        }}
      >
        <Icon name={kind === "local" ? "git-branch" : "cloud"} />
        <span title={label === reference.name ? undefined : reference.name}>{label}</span>
        <small className="branch-age">{age?.label ?? "–"}</small>
        {reference.current && <Icon name="check" size={12} />}
      </button>
      <GraphVisibilityButton
        visible={!visibility.hiddenBranches?.includes(key)}
        label={t(visibility.hiddenBranches?.includes(key) ? "sidebar.showBranch" : "sidebar.hideBranch", {
          name: reference.name,
        })}
        onToggle={() =>
          setVisibility((value) => {
            const keys = branchVisibilityKeys(kind, [reference.name], refs);
            const hidden = value.hiddenBranches ?? [];
            return {
              ...value,
              hiddenBranches: hidden.includes(key)
                ? hidden.filter((entry) => !keys.includes(entry))
                : [...new Set([...hidden, ...keys])],
            };
          })
        }
      />
      <CopyButton value={reference.name} label={t("sidebar.copyReferenceName")} />
      <button
        type="button"
        className="icon-button pin-branch"
        aria-label={t(pinned ? "sidebar.unpinNamed" : "sidebar.pinNamed", { name: reference.name })}
        title={t(pinned ? "sidebar.unpinBranch" : "sidebar.pinBranch")}
        onClick={onPin}
      >
        <Icon name="star" size={12} />
      </button>
      {kind === "local" && !pinnedGroup && (
        <button
          className="icon-button rename-branch"
          disabled={disabled}
          aria-label={t("branch.rename") + ": " + reference.name}
          title={t("branch.rename") + ": " + reference.name}
          onClick={() => setBranchRequest({ action: "rename", kind, name: reference.name })}
        >
          <Icon name="square-pen" size={12} />
        </button>
      )}
    </div>
  );
}
