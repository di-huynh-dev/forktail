import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { WorkflowRunSnapshot } from "../utils/workflows";
import type { Dispatch, SetStateAction } from "react";
import type { PanelMode } from "../types/workflows.types";

export function WorkflowRunView({ runSnapshot, onOpenConflicts, runBusy, resumePaused, abortActive, retryFailed, setMode, onClose }: {
  runSnapshot: WorkflowRunSnapshot;
  onOpenConflicts: () => void;
  runBusy: boolean;
  resumePaused: () => Promise<void>;
  abortActive: () => Promise<void>;
  retryFailed: () => Promise<void>;
  setMode: Dispatch<SetStateAction<PanelMode>>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <div className="runner-steps">
        {runSnapshot.steps.map((step) => (
          <div className={`runner-step-row is-${step.status}`} key={step.index}>
            <div className="runner-step-main">
              <div className="runner-step-left">
                <Icon
                  name={
                    step.status === "done"
                      ? "circle-check"
                      : step.status === "conflict" || step.status === "failed"
                        ? "triangle-alert"
                        : step.status === "running"
                          ? "refresh-cw"
                          : "minus"
                  }
                  size={14}
                />
                <div>
                  <div className="runner-step-title">
                    {step.index + 1}. {step.title}
                  </div>
                  {step.detail && <div className="runner-step-detail">{step.detail}</div>}
                </div>
              </div>
              {step.durationMs !== null && (
                <span className="workflow-scope-badge">
                  {(step.durationMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>
            {step.output && <pre className="runner-step-output">{step.output}</pre>}
          </div>
        ))}
      </div>

      {runSnapshot.status === "pausedConflict" && (
        <div className="runner-conflict-box">
          <strong>
            {t("workflows.conflictTitle", { count: runSnapshot.conflictFiles.length })}
          </strong>
          <div className="runner-conflict-files">
            {runSnapshot.conflictFiles.map((file) => (
              <code key={file}>{file}</code>
            ))}
          </div>
          <div className="workflows-active-actions">
            <button type="button" className="workflows-btn" onClick={onOpenConflicts}>
              {t("workflows.openConflicts")}
            </button>
            <button
              type="button"
              className="workflows-btn primary"
              disabled={runBusy}
              onClick={() => void resumePaused()}
            >
              <Icon name="play" size={12} />
              <span>{t("workflows.resume")}</span>
            </button>
            <button
              type="button"
              className="workflows-btn danger"
              disabled={runBusy}
              onClick={() => void abortActive()}
            >
              {t("workflows.abort")}
            </button>
          </div>
        </div>
      )}

      {runSnapshot.status === "failed" && (
        <div className="runner-footer">
          <span className="workflow-error-inline" style={{ flex: 1 }}>
            {runSnapshot.error}
          </span>
          <div className="workflows-active-actions">
            <button
              type="button"
              className="workflows-btn primary"
              disabled={runBusy}
              onClick={() => void retryFailed()}
            >
              <Icon name="refresh-cw" size={12} />
              <span>{t("workflows.retryStep")}</span>
            </button>
            <button
              type="button"
              className="workflows-btn danger"
              disabled={runBusy}
              onClick={() => void abortActive()}
            >
              {t("workflows.abort")}
            </button>
          </div>
        </div>
      )}

      {(runSnapshot.status === "completed" || runSnapshot.status === "aborted") && (
        <div className="runner-footer">
          <span className="workflow-hint">
            {t(`workflows.status.${runSnapshot.status}`)}
          </span>
          <div className="workflows-active-actions">
            <button
              type="button"
              className="workflows-btn"
              onClick={() => setMode("list")}
            >
              {t("workflows.backToList")}
            </button>
            <button type="button" className="workflows-btn primary" onClick={onClose}>
              {t("common.close")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
