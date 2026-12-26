import { useId, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { Decision, SecurityFinding, Verdict } from "../types/security.types";
import "@/core/components/dialog/RepositoryDialogs.css";

const choices: Exclude<Decision, "open">[] = ["false_positive", "accepted_risk"];
const periods = [30, 90, 180, 365];

export default function DecisionDialog({
  finding,
  onDecide,
  onClose,
}: {
  finding: SecurityFinding;
  onDecide: (verdict: Verdict) => Promise<string | null>;
  onClose: () => void;
}) {
  const { t, message } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [decision, setDecision] = useState<(typeof choices)[number]>("false_positive");
  const [reason, setReason] = useState("");
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const incomplete = !reason.trim();
  async function save() {
    if (busy || incomplete) return;
    setBusy(true);
    const failure = await onDecide({
      finding: finding.id,
      decision,
      reason: reason.trim(),
      days: decision === "accepted_risk" ? days : null,
    });
    setBusy(false);
    if (failure) setError(failure);
    else onClose();
  }
  return (
    <dialog
      ref={dialog}
      className="git-dialog security-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="shield-check" size={14} />
          </span>
          <h2 id={`${id}-title`}>{t("security.decision.title")}</h2>
        </header>
        <p>{finding.title}</p>
        <div className="reset-modes" role="radiogroup" aria-labelledby={`${id}-title`}>
          {choices.map((choice) => (
            <label key={choice} className="reset-mode">
              <input
                type="radio"
                name={`${id}-decision`}
                checked={choice === decision}
                disabled={busy}
                onChange={() => setDecision(choice)}
              />
              <span>
                <strong>{t(`security.decision.${choice}`)}</strong>
                <small>{t(`security.decision.${choice}.hint`)}</small>
              </span>
            </label>
          ))}
        </div>
        {decision === "accepted_risk" && (
          <label>
            {t("security.decision.period")}
            <select value={days} disabled={busy} onChange={(event) => setDays(Number(event.target.value))}>
              {periods.map((period) => (
                <option key={period} value={period}>
                  {t("security.decision.days", { count: period })}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("security.decision.reason")}
          <textarea
            data-autofocus
            rows={3}
            maxLength={1000}
            value={reason}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <p className="dialog-note">
          <Icon name="info" size={14} />
          <span>{t("security.decision.local")}</span>
        </p>
        {error && (
          <p className="dialog-note is-danger" role="alert">
            <Icon name="triangle-alert" size={14} />
            <span>{message(error)}</span>
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="primary"
            aria-disabled={incomplete || busy}
            title={incomplete ? t("common.fillRequired") : undefined}
          >
            {t(busy ? "common.saving" : "common.save")}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
