import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { RefObject } from "react";
import type { FileSelection } from "@/core/git/worktree";
import type { HunkAction } from "../types/changes.types";

export function DiscardHunkDialog({
  discardDialog,
  diffId,
  pending,
  closeDiscard,
  discard,
  selection,
  actionError,
  externalBusy,
  actHunk,
}: {
  discardDialog: RefObject<HTMLDialogElement | null>;
  diffId: string;
  pending: boolean;
  closeDiscard: () => void;
  discard: { index: number; patch: string; lines?: number[]; deletesNewFile: boolean } | null;
  selection: FileSelection | null;
  actionError: string;
  externalBusy: boolean;
  actHunk: (action: HunkAction, index: number, patch: string, selectedLines?: number[]) => Promise<void>;
}) {
  const { t, message } = useI18n();
  return (
    <dialog
      ref={discardDialog}
      className="discard-hunk-dialog"
      aria-labelledby={`${diffId}-discard-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) closeDiscard();
      }}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="trash-2" size={14} />
        </span>
        <h2 id={`${diffId}-discard-title`}>
          {discard?.lines?.length
            ? t("hunk.discardLinesConfirmTitle", { count: discard.lines.length })
            : t("hunk.discardConfirmTitle")}
        </h2>
      </header>
      <p>
        {discard?.deletesNewFile
          ? t("hunk.discardNewFileDescription")
          : discard?.lines?.length
            ? t("hunk.discardLinesConfirmDescription", { count: discard.lines.length })
            : t("hunk.discardConfirmDescription")}
      </p>
      <code>{selection?.path}</code>
      {actionError && <p role="alert">{message(actionError)}</p>}
      <footer>
        <button autoFocus={!!discard} disabled={pending} onClick={closeDiscard}>
          {t("common.cancel")}
        </button>
        <button
          className="discard-hunk"
          disabled={pending || externalBusy}
          onClick={() => {
            if (discard) void actHunk("discard", discard.index, discard.patch, discard.lines);
          }}
        >
          {pending
            ? t("operation.inProgress")
            : discard?.lines?.length
              ? t("hunk.discardLines", { count: discard.lines.length })
              : t("hunk.discard")}
        </button>
      </footer>
    </dialog>
  );
}
