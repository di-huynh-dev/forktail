import { useId } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { CommitCheck } from "../types/changes.types";
import { checkGroups, reviewPaths } from "../utils/checklist";
import { CommitCheckGroups } from "./CommitCheckGroups";
import "@/core/components/dialog/RepositoryDialogs.css";

export function CommitReviewDialog({
  check,
  changed,
  checking,
  onReviewDiff,
  onBack,
  onConfirm,
}: {
  check: CommitCheck | null;
  changed: boolean;
  checking: boolean;
  onReviewDiff: (path: string) => boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const files = check?.files ?? [];
  const groups = checkGroups(files, 0).filter(({ review }) => review);
  const paths = reviewPaths(files);
  return (
    <dialog
      ref={dialog}
      className="git-dialog commit-review-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={(event) => {
        event.preventDefault();
        if (!checking) onBack();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="triangle-alert" size={14} />
        </span>
        <h2 id={`${id}-title`}>{t("commitChecklist.review.title")}</h2>
      </header>
      <div id={`${id}-text`} className="commit-review-text">
        {changed && <p role="alert">{t("commitChecklist.review.changed")}</p>}
        {groups.length > 0 && <p>{t("commitChecklist.review.description")}</p>}
        {!check?.complete && <p>{t("commitChecklist.incompleteHint")}</p>}
      </div>
      <CommitCheckGroups groups={groups} />
      <footer>
        {paths.length > 0 && (
          <button
            type="button"
            className="commit-review-diff"
            disabled={checking}
            onClick={() => {
              if (paths.some(onReviewDiff)) onBack();
            }}
          >
            {t("commitChecklist.review.diff")}
          </button>
        )}
        <button type="button" data-autofocus disabled={checking} onClick={onBack}>
          {t("commitChecklist.review.back")}
        </button>
        <button type="button" className="dialog-danger" disabled={checking} onClick={onConfirm}>
          {t(checking ? "commitChecklist.state.checking" : "commitChecklist.review.confirm")}
        </button>
      </footer>
    </dialog>
  );
}
