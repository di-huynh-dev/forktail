import { useEffect, useId, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import { useLoaded } from "@/core/utils/use-loaded";
import reviewApi from "../services/review.api";
import type { Prepared, ReviewRequest } from "../types/review.types";
import { aiName } from "../utils/ai-name";
import PreparedReview from "./PreparedReview";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./ReviewPreview.css";

export default function ReviewPreview({
  request,
  onSend,
  onClose,
}: {
  request: ReviewRequest;
  onSend: (prepared: Prepared) => void;
  onClose: () => void;
}) {
  const { t, message } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [excluded, setExcluded] = useState<string[]>([]);
  const [last, setLast] = useState<Prepared | null>(null);
  const wanted = { ...request, excluded };
  const loaded = useLoaded(JSON.stringify(wanted), () => reviewApi.prepare({ request: wanted }));
  const current = loaded?.value ?? null;
  useEffect(() => {
    if (current) setLast(current);
  }, [current]);
  const prepared = current ?? (loaded ? null : last);
  const ready = !!current?.id;
  return (
    <dialog
      ref={dialog}
      className="git-dialog review-preview"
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
          <Icon name="sparkles" size={14} />
        </span>
        <div>
          <h2 id={id}>{t("mergeRequests.review.preview.title")}</h2>
          <p>{aiName(request.ai)}</p>
        </div>
      </header>
      {prepared ? (
        <PreparedReview prepared={prepared} ai={request.ai} excluded={excluded} onExclude={setExcluded} />
      ) : loaded ? (
        <p className="dialog-note is-danger" role="alert">
          <Icon name="info" size={13} />
          <span>{message(String(loaded.error).replace(/^Error: /, ""))}</span>
        </p>
      ) : (
        <Skeleton rows={6} label={t("mergeRequests.readingChanges")} />
      )}
      <footer>
        <button type="button" data-autofocus onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button type="button" className="primary" aria-disabled={!ready} onClick={() => ready && onSend(current)}>
          {t("mergeRequests.review.preview.send")}
        </button>
      </footer>
    </dialog>
  );
}
