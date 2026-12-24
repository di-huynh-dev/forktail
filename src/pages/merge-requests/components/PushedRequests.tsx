import { useId } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { MergeRequest } from "../types/merge-requests.types";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./PushedRequests.css";

export default function PushedRequests({
  branch,
  requests,
  onOpen,
  onClose,
}: {
  branch: string;
  requests: MergeRequest[];
  onOpen: (request: MergeRequest) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  return (
    <dialog
      ref={dialog}
      className="git-dialog pushed-requests"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="git-pull-request" size={14} />
        </span>
        <h2 id={id}>{t("mergeRequests.pushed.chooseTitle", { branch })}</h2>
      </header>
      <ul>
        {requests.map((request, index) => (
          <li key={`${request.target_project_id} ${request.iid}`}>
            <button type="button" data-autofocus={index === 0 || undefined} onClick={() => onOpen(request)}>
              <strong>
                {t("mergeRequests.number", { iid: request.iid })} {request.title}
              </strong>
              <code>
                {request.source_branch} → {request.target_branch}
              </code>
            </button>
          </li>
        ))}
      </ul>
      <footer>
        <button type="button" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </footer>
    </dialog>
  );
}
