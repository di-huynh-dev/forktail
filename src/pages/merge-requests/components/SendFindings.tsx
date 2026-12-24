import { useEffect, useId, useRef, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { Outgoing, SendLock, SendState } from "../types/review.types";
import { sendInOrder, type Sent } from "../utils/review-send";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./ReviewPreview.css";

export default function SendFindings({
  iid,
  items,
  error,
  lock,
  onLoad,
  onSend,
  onClose,
}: {
  iid: number;
  items: Outgoing[] | null;
  error: string | null;
  lock: SendLock | null;
  onLoad: () => void;
  onSend: (item: Outgoing) => Promise<Sent>;
  onClose: (sent: number) => void;
}) {
  const { t, message } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [states, setStates] = useState<Record<string, SendState>>({});
  const [busy, setBusy] = useState(false);
  const stopped = useRef(false);
  useEffect(() => {
    if (lock) stopped.current = true;
  }, [lock]);
  const all = items ?? [];
  const inState = (state: SendState["state"]) => all.filter((item) => states[item.id]?.state === state);
  const sent = inState("sent").length;
  const left = all.filter((item) => !["sent", "unsure"].includes(states[item.id]?.state ?? ""));
  const placed = all.filter(({ position }) => position).length;
  const started = Object.keys(states).length > 0;
  const ready = left.length > 0 && !lock && !busy;
  async function send() {
    if (!ready) return;
    stopped.current = false;
    setBusy(true);
    const finished = await sendInOrder(
      left,
      onSend,
      (item, state) => setStates((current) => ({ ...current, [item]: state })),
      () => stopped.current,
    );
    setBusy(false);
    if (finished && !inState("unsure").length) onClose(all.length);
  }
  return (
    <dialog
      ref={dialog}
      className="git-dialog review-preview"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose(sent);
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="square-pen" size={14} />
        </span>
        <h2 id={id}>
          {items
            ? t("mergeRequests.review.send.title", { count: all.length, iid })
            : t("mergeRequests.review.sendNone")}
        </h2>
      </header>
      {lock && (
        <p className="dialog-note is-warning" role="alert">
          <Icon name="triangle-alert" size={13} />
          <span>{t(`mergeRequests.review.lock.${lock}`)}</span>
        </p>
      )}
      {items ? (
        <>
          <p className="dialog-note">
            <Icon name="info" size={13} />
            <span>
              {t("mergeRequests.review.send.where", { placed, general: all.length - placed })}{" "}
              {t("mergeRequests.review.send.notice", { count: all.length })}
            </span>
          </p>
          <ol className="review-outgoing">
            {items.map(({ id: item, place, body }) => {
              const state = states[item];
              return (
                <li key={item}>
                  <code>{place}</code>
                  {state && (
                    <strong data-state={state.state}>{t(`mergeRequests.review.send.state.${state.state}`)}</strong>
                  )}
                  <p>{body}</p>
                  {state?.reason && (
                    <p className="review-preview-error" role="alert">
                      {state.reason}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : error !== null ? (
        <div className="dialog-note is-danger" role="alert">
          <Icon name="info" size={13} />
          <span>{message(error.replace(/^Error: /, ""))}</span>
          <button type="button" onClick={onLoad}>
            {t("common.retry")}
          </button>
        </div>
      ) : (
        <Skeleton rows={4} label={t("mergeRequests.readingChanges")} />
      )}
      <footer>
        {started && <p role="status">{t("mergeRequests.review.send.progress", { sent, count: all.length })}</p>}
        <button
          type="button"
          data-autofocus
          onClick={() => {
            if (busy) stopped.current = true;
            else onClose(sent);
          }}
        >
          {t(busy ? "mergeRequests.review.ai.stop" : started ? "common.close" : "common.cancel")}
        </button>
        {(!started || busy || left.length > 0) && (
          <button type="button" className="primary" aria-disabled={!ready} onClick={() => void send()}>
            {busy
              ? t("mergeRequests.sending")
              : t(started ? "mergeRequests.review.send.rest" : "mergeRequests.review.send.confirm", {
                  count: left.length,
                })}
          </button>
        )}
      </footer>
    </dialog>
  );
}
