import { useI18n } from "@/core/i18n/i18n";
import { useId, type KeyboardEvent, type SyntheticEvent } from "react";
import { DisclosureSummary, Icon } from "@/core/components/icon/WorkspaceControls";
import type { PushInfo, Rejection, RemoteCommit } from "../types/branches.types";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";

export type Attempt = { source: PushInfo; remote: string; target: string; upstream: boolean };

export type ForcePush = Attempt & { expected: string; lost: number; commits: RemoteCommit[] };

export type RejectedPush = Attempt & Rejection & { expected: string; detail: string };

export function RemoteCommits({ commits, total }: { commits: RemoteCommit[]; total: number }) {
  const { t } = useI18n();
  return (
    <ul className="push-remote-commits">
      {commits.map((commit) => (
        <li key={commit.sha}>
          <code>{commit.shortSha}</code>
          <span title={commit.subject}>{commit.subject}</span>
          <small>{commit.author}</small>
        </li>
      ))}
      {total > commits.length && (
        <li className="push-remote-more">{t("push.rejected.more", { count: total - commits.length })}</li>
      )}
    </ul>
  );
}

function useModal(onCancel: () => void) {
  const dialog = useModalDialog();
  return {
    ref: dialog,
    onCancel: (event: SyntheticEvent) => {
      event.preventDefault();
      onCancel();
    },
    onKeyDown: (event: KeyboardEvent) => event.stopPropagation(),
  };
}

export function PushRejectedDialog({
  request,
  busy,
  onIntegrate,
  onForce,
  onClose,
}: {
  request: RejectedPush;
  busy: boolean;
  onIntegrate: () => void;
  onForce: () => void;
  onClose: () => void;
}) {
  const { t, message } = useI18n();
  const titleId = useId();
  const modal = useModal(() => {
    if (!busy) onClose();
  });
  const destination = `${request.remote}/${request.target}`;
  const mode = integrationMode();
  return (
    <dialog {...modal} className="git-dialog push-rejected-dialog" aria-labelledby={titleId}>
      <form
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) onIntegrate();
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="arrow-down-to-line" size={14} />
          </span>
          <div>
            <h2 id={titleId}>{t("push.rejected.title", { destination })}</h2>
            <p>{t("push.rejected.summary", { count: request.incoming, destination, branch: request.source.branch })}</p>
          </div>
        </header>
        <fieldset disabled={busy}>
          <RemoteCommits commits={request.commits} total={request.incoming} />
          <p className="dialog-note">
            <Icon name="info" size={14} />
            {t(mode === "merge" ? "push.rejected.mergeNote" : "push.rejected.rebaseNote", {
              count: request.outgoing,
              branch: request.source.branch,
            })}
          </p>
          <details className="push-git-output">
            <DisclosureSummary>{t("push.rejected.gitOutput")}</DisclosureSummary>
            <pre>{message(request.detail)}</pre>
          </details>
          <footer>
            <button type="button" className="push-force-link" onClick={onForce}>
              {t("push.rejected.forceInstead")}
            </button>
            <span className="dialog-spacer" />
            <button type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="primary" data-autofocus>
              {busy
                ? t("common.pleaseWait")
                : t(mode === "merge" ? "push.rejected.mergeAndPush" : "push.rejected.rebaseAndPush")}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}

export function ForcePushDialog({
  request,
  busy,
  onConfirm,
  onClose,
}: {
  request: ForcePush;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const modal = useModal(() => {
    if (!busy) onClose();
  });
  const destination = `${request.remote}/${request.target}`;
  return (
    <dialog {...modal} className="git-dialog push-rejected-dialog" aria-labelledby={titleId}>
      <form
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) onConfirm();
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="arrow-up-from-line" size={14} />
          </span>
          <div>
            <h2 id={titleId}>{t("push.force.title")}</h2>
            <p>{t("push.force.rejected", { destination })}</p>
          </div>
        </header>
        <fieldset disabled={busy}>
          <p className="dialog-note is-danger">
            <Icon name="info" size={14} />
            {request.lost > 0
              ? t("push.force.lost", { count: request.lost, destination, branch: request.source.branch })
              : t("push.force.replaces", { destination, branch: request.source.branch })}
          </p>
          {request.commits.length > 0 && <RemoteCommits commits={request.commits} total={request.lost} />}
          <p className="dialog-note">
            <Icon name="info" size={14} />
            {t("push.force.leaseNote", { destination })}
          </p>
          <footer>
            <span className="dialog-spacer" />
            <button type="button" data-autofocus onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="dialog-danger">{busy ? t("common.pleaseWait") : t("push.force.confirm")}</button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}

// Integrating follows the pull preference when it can join diverged histories, otherwise rebases.
export function integrationMode(): "merge" | "rebase" {
  try {
    return localStorage.getItem("forktail.pullMode") === "merge" ? "merge" : "rebase";
  } catch {
    return "rebase";
  }
}
