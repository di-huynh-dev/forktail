import { formatElapsed, shortenHomePath, stepState, type ActiveCloneJob, type CloneStep } from "../utils/clone-helpers";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, RefObject, SetStateAction } from "react";

const CLONE_STEPS: CloneStep[] = ["connecting", "counting", "receiving", "resolving"];

export function CloneProgress({ activeClone, now, phaseKey, stats, showLog, setShowLog, logRef, showLiveLine, onCancelClone, onContinueInBackground }: {
  activeClone: ActiveCloneJob;
  now: number;
  phaseKey: string;
  stats: string;
  showLog: boolean;
  setShowLog: Dispatch<SetStateAction<boolean>>;
  logRef: RefObject<HTMLDivElement | null>;
  showLiveLine: boolean | "";
  onCancelClone: (() => void) | undefined;
  onContinueInBackground: (() => void) | null;
}) {
  const { t } = useI18n();
  return (
    <div className="clone-shell">
      <div className="clone-card" role="status" aria-live="polite">
        <div className="clone-progress-head">
          <div className="clone-progress-repo">
            <h2>
              <span className="clone-spinner" aria-hidden="true" />
              <span>{activeClone.name}</span>
            </h2>
            <p title={`${activeClone.url} → ${activeClone.destination}`}>
              {activeClone.url} → {shortenHomePath(activeClone.destination)}
            </p>
          </div>
          <span className="clone-timer" aria-label="Elapsed time">
            {formatElapsed(now - activeClone.startedAt)}
          </span>
        </div>

        <div>
          <div className="clone-phase-row">
            <span className="clone-phase-label">
              {activeClone.cancelling ? t("clone.cancelling") : t(phaseKey)}
            </span>
            {stats && <span className="clone-phase-stats">{stats}</span>}
          </div>
          <div
            className={`clone-bar-track${activeClone.percent === null ? " indeterminate" : ""}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={activeClone.percent ?? undefined}
          >
            <div
              className="clone-bar-fill"
              style={activeClone.percent !== null ? { width: `${activeClone.percent}%` } : undefined}
            />
          </div>
          <div className="clone-steps">
            {CLONE_STEPS.map((step) => {
              const state = stepState(activeClone, step);
              return (
                <span key={step} className={`clone-step ${state}`}>
                  {state === "done" ? (
                    <Icon name="check" size={11} />
                  ) : (
                    <span className="clone-step-dot" aria-hidden="true" />
                  )}
                  <span>{t(`clone.step.${step}`)}</span>
                </span>
              );
            })}
          </div>
        </div>

        <div className="clone-log-section">
          <button
            type="button"
            className="clone-log-toggle"
            aria-expanded={showLog}
            onClick={() => setShowLog((value) => !value)}
          >
            <Icon name={showLog ? "chevron-down" : "chevron-right"} size={12} />
            {t(showLog ? "clone.hideOutput" : "clone.showOutput")}
          </button>
          {showLog && (
            <div className="clone-log-console" ref={logRef}>
              {activeClone.logs.length === 0 && !showLiveLine ? (
                <div className="clone-log-line">{t("clone.waitingForServer")}</div>
              ) : (
                <>
                  {activeClone.logs.map((line, index) => (
                    <div key={index} className="clone-log-line">{line}</div>
                  ))}
                  {showLiveLine && (
                    <div className="clone-log-line live">{activeClone.detail}</div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="clone-footer">
          <button
            type="button"
            className="clone-danger-btn"
            disabled={activeClone.cancelling}
            onClick={onCancelClone}
          >
            <Icon name="x" size={13} />
            <span>{activeClone.cancelling ? t("clone.cancelling") : t("clone.cancel")}</span>
          </button>
          {onContinueInBackground && (
            <button type="button" onClick={onContinueInBackground}>
              <span>{t("clone.continueInBackground")}</span>
              <Icon name="arrow-right" size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
