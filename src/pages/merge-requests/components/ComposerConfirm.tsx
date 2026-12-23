import { useId } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { ProjectProfile } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import type { ComposeWarning } from "../utils/compose";
import { deployEffect } from "../utils/merge";
import { ComposerWarnings } from "./ComposerForm";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./MergeRequestReview.css";

export default function ComposerConfirm({
  project,
  source,
  target,
  title,
  commits,
  warnings,
  profile,
  confirm,
  onConfirm,
  onClose,
}: {
  project: string;
  source: string;
  target: string;
  title: string;
  commits: number;
  warnings: ComposeWarning[];
  profile: ProjectProfile | null;
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const deploy = deployEffect(profile, target);
  return (
    <dialog
      ref={dialog}
      className="git-dialog merge-request-merge"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="triangle-alert" size={14} />
        </span>
        <h2 id={id}>{t("mergeRequests.compose.confirmTitle", { target })}</h2>
      </header>
      <dl className="merge-request-summary">
        <dt>{t("mergeRequests.project")}</dt>
        <dd>{project}</dd>
        <dt>{t("mergeRequests.request")}</dt>
        <dd>{title}</dd>
        <dt>{t("mergeRequests.branches")}</dt>
        <dd>
          <code>{source}</code> → <code>{target}</code>
        </dd>
        <dt>{t("mergeRequests.contents")}</dt>
        <dd>{t("mergeRequests.commits", { count: commits })}</dd>
      </dl>
      <p className="dialog-note">
        <Icon name="info" size={14} />
        <span>
          {t("mergeRequests.compose.confirmHint", { target })}
          {deploy?.key.endsWith(".byTag") && ` ${t("mergeRequests.compose.noTag")}`}
        </span>
      </p>
      <ComposerWarnings warnings={warnings} />
      <footer>
        <button type="button" data-autofocus onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button type="button" className="primary" onClick={onConfirm}>
          {confirm}
        </button>
      </footer>
    </dialog>
  );
}
