import { useId, useState } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { modifierKey } from "@/core/utils/keyboard";
import { readDraft, saveDraft } from "../utils/drafts";

export default function CommentForm({
  draftKey,
  label,
  submit,
  autoFocus = false,
  onSend,
  onCancel,
}: {
  draftKey: string;
  label: string;
  submit: string;
  autoFocus?: boolean;
  onSend: (text: string) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [text, setText] = useState(() => readDraft(draftKey));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const empty = !text.trim();
  const change = (value: string) => {
    setText(value);
    saveDraft(draftKey, value);
  };
  async function send() {
    if (empty || sending) return;
    setSending(true);
    setError(null);
    const failure = await onSend(text.trim());
    setSending(false);
    setError(failure);
    if (failure) return;
    change("");
    onCancel?.();
  }
  return (
    <form
      className="merge-request-form"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void send();
        } else if (event.key === "Escape" && onCancel) {
          event.preventDefault();
          event.stopPropagation();
          if (!sending) onCancel();
        }
      }}
    >
      <textarea
        rows={3}
        value={text}
        autoFocus={autoFocus}
        readOnly={sending}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id : undefined}
        placeholder={label}
        onChange={(event) => change(event.target.value)}
      />
      {error && (
        <p id={id} className="merge-request-error" role="alert">
          {error}
        </p>
      )}
      <div className="merge-request-form-actions">
        {onCancel && (
          <button type="button" disabled={sending} onClick={onCancel}>
            {t("common.cancel")}
          </button>
        )}
        <button
          type="submit"
          className="primary"
          aria-disabled={empty || sending}
          title={empty ? t("mergeRequests.commentEmpty") : `${modifierKey}+↵`}
        >
          {sending ? t("mergeRequests.sending") : submit}
        </button>
      </div>
    </form>
  );
}
