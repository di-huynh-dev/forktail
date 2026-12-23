import { useId, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { ProjectProfile } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import type { MergeRequestDetail } from "../types/merge-requests.types";
import { deployEffect, mergeWarnings } from "../utils/merge";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./MergeRequestReview.css";

export default function MergeRequestMergeDialog({
  project,
  detail,
  profile,
  onMerge,
  onClose,
}: {
  project: string;
  detail: MergeRequestDetail;
  profile: ProjectProfile | null;
  onMerge: (removeSource: boolean) => Promise<string | null>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [{ request, commits }] = useState(detail);
  const [warnings] = useState(() => mergeWarnings(detail));
  const [removeSource, setRemoveSource] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deploy = deployEffect(profile, request.target_branch);
  const deployNote = deploy && (
    <p className={`dialog-note${deploy.warning ? " is-warning" : ""}`}>
      <Icon name={deploy.warning ? "triangle-alert" : "info"} size={14} />
      <span>{t(deploy.key, { branch: request.target_branch, stage: t(`mergeRequests.stage.${deploy.stage}`) })}</span>
    </p>
  );
  async function merge() {
    if (busy || error) return;
    setBusy(true);
    const failure = await onMerge(removeSource);
    setBusy(false);
    if (failure) setError(failure);
    else onClose();
  }
  return (
    <dialog
      ref={dialog}
      className="git-dialog merge-request-merge"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="git-merge" size={14} />
        </span>
        <h2 id={`${id}-title`}>{t("mergeRequests.mergeTitle", { iid: request.iid, target: request.target_branch })}</h2>
      </header>
      <dl className="merge-request-summary">
        <dt>{t("mergeRequests.project")}</dt>
        <dd>{project}</dd>
        <dt>{t("mergeRequests.request")}</dt>
        <dd>{request.title}</dd>
        <dt>{t("mergeRequests.branches")}</dt>
        <dd>
          <code>{request.source_branch}</code> → <code>{request.target_branch}</code>
        </dd>
        <dt>{t("mergeRequests.contents")}</dt>
        <dd>{t("mergeRequests.commits", { count: commits.length })}</dd>
      </dl>
      {deployNote}
      {warnings.length > 0 && (
        <ul className="merge-request-warnings dialog-note is-warning">
          {warnings.map(({ key, count }) => (
            <li key={key}>{t(key, count === undefined ? undefined : { count })}</li>
          ))}
        </ul>
      )}
      {request.squash && <p className="merge-request-muted">{t("mergeRequests.squash")}</p>}
      {request.force_remove_source_branch ? (
        <p className="merge-request-muted">
          {t("mergeRequests.deleteSourceForced", { branch: request.source_branch })}
        </p>
      ) : (
        <label className="merge-request-option">
          <input
            type="checkbox"
            checked={removeSource}
            disabled={busy || !!error}
            onChange={(event) => setRemoveSource(event.target.checked)}
          />
          <span>{t("mergeRequests.deleteSource", { branch: request.source_branch })}</span>
        </label>
      )}
      {error && (
        <p className="merge-request-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <button type="button" data-autofocus aria-disabled={busy} onClick={() => !busy && onClose()}>
          {t(error ? "common.close" : "common.cancel")}
        </button>
        {!error && (
          <button type="button" className="primary" aria-disabled={busy} onClick={() => void merge()}>
            <Icon name="git-merge" size={14} />
            {t(busy ? "mergeRequests.merging" : "mergeRequests.merge")}
          </button>
        )}
      </footer>
    </dialog>
  );
}
