import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { PreflightReport } from "../utils/workflows";
import type { Dispatch, SetStateAction } from "react";
import type { PanelMode } from "../types/workflows.types";

export function WorkflowPreflight({ preflightLoading, preflightError, preflight, tagInput, setTagInput, commandsApproved, setCommandsApproved, setMode, canLaunch, startExecution }: {
  preflightLoading: boolean;
  preflightError: string | null;
  preflight: PreflightReport | null;
  tagInput: string;
  setTagInput: Dispatch<SetStateAction<string>>;
  commandsApproved: boolean;
  setCommandsApproved: Dispatch<SetStateAction<boolean>>;
  setMode: Dispatch<SetStateAction<PanelMode>>;
  canLaunch: boolean;
  startExecution: () => Promise<void>;
}) {
  const { t } = useI18n();
  return (
    <>
      {preflightLoading && <p className="workflow-hint">{t("common.loading")}</p>}
      {preflightError && <div className="workflow-error-inline">{preflightError}</div>}

      {preflight && (
        <>
          <div className="preflight-summary-grid">
            <div className="preflight-stat">
              <span className="preflight-stat-label">{t("workflows.preflight.workingTree")}</span>
              <span
                className={`preflight-stat-value ${
                  preflight.workingTreeClean ? "is-ok" : "is-warn"
                }`}
              >
                {preflight.workingTreeClean
                  ? t("workflows.preflight.clean")
                  : preflight.willAutoStash
                    ? t("workflows.preflight.dirtyAutoStash", {
                        count: preflight.dirtyCount,
                      })
                    : t("workflows.preflight.dirtyBlocked", {
                        count: preflight.dirtyCount,
                      })}
              </span>
            </div>
            <div className="preflight-stat">
              <span className="preflight-stat-label">{t("workflows.preflight.currentBranch")}</span>
              <span className="preflight-stat-value">
                {preflight.currentBranch ?? "HEAD"}
              </span>
            </div>
            <div className="preflight-stat">
              <span className="preflight-stat-label">{t("workflows.preflight.latestTag")}</span>
              <span className="preflight-stat-value">
                {preflight.latestTag ?? t("workflows.preflight.noTag")}
              </span>
            </div>
          </div>

          {preflight.needsTagInput && (
            <div className="preflight-tag-box">
              <div className="preflight-tag-input">
                <label htmlFor="wf-tag-input">{t("workflows.preflight.tagLabel")}</label>
                <input
                  id="wf-tag-input"
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                />
              </div>
              <div className="preflight-semver-chips">
                <button
                  type="button"
                  className={`workflows-btn sm${
                    tagInput === preflight.suggestedPatch ? " primary" : ""
                  }`}
                  onClick={() => setTagInput(preflight.suggestedPatch)}
                >
                  Patch {preflight.suggestedPatch}
                </button>
                <button
                  type="button"
                  className={`workflows-btn sm${
                    tagInput === preflight.suggestedMinor ? " primary" : ""
                  }`}
                  onClick={() => setTagInput(preflight.suggestedMinor)}
                >
                  Minor {preflight.suggestedMinor}
                </button>
                <button
                  type="button"
                  className={`workflows-btn sm${
                    tagInput === preflight.suggestedMajor ? " primary" : ""
                  }`}
                  onClick={() => setTagInput(preflight.suggestedMajor)}
                >
                  Major {preflight.suggestedMajor}
                </button>
              </div>
            </div>
          )}

          {preflight.untrustedCommands.length > 0 && (
            <div className="preflight-trust-box">
              <strong>{t("workflows.trust.title")}</strong>
              <span className="workflow-hint">{t("workflows.trust.description")}</span>
              <pre className="preflight-trust-cmds">
                {preflight.untrustedCommands.join("\n")}
              </pre>
              <label className="workflow-check">
                <input
                  type="checkbox"
                  checked={commandsApproved}
                  onChange={(e) => setCommandsApproved(e.target.checked)}
                />
                <span>{t("workflows.trust.approveCheckbox")}</span>
              </label>
            </div>
          )}

          <div className="runner-steps">
            {preflight.stepPreviews.map((step) => (
              <div className="runner-step-row" key={step.index}>
                <div className="runner-step-main">
                  <div className="runner-step-left">
                    <span className="workflow-step-index">{step.index + 1}</span>
                    <div>
                      <div className="runner-step-title">{step.summary}</div>
                      {step.commandPreview && (
                        <div className="runner-step-detail">$ {step.commandPreview}</div>
                      )}
                      {step.commitsCount !== null && (
                        <div className="runner-step-detail">
                          {t("workflows.preflight.commitsCount", {
                            count: step.commitsCount,
                          })}
                          {step.fastForward !== null &&
                            ` · ${
                              step.fastForward
                                ? t("workflows.preflight.fastForward")
                                : t("workflows.preflight.mergeCommit")
                            }`}
                        </div>
                      )}
                      {step.detail && !step.commandPreview && step.commitsCount === null && (
                        <div className="runner-step-detail">{step.detail}</div>
                      )}
                      {step.warning && (
                        <div className="runner-step-warning">⚠ {step.warning}</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="runner-footer">
            <span className="workflow-hint">{t("workflows.preflight.readyHint")}</span>
            <div className="workflows-active-actions">
              <button type="button" className="workflows-btn" onClick={() => setMode("list")}>
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="workflows-btn primary"
                disabled={!canLaunch}
                onClick={() => void startExecution()}
              >
                <Icon name="play" size={12} />
                <span>
                  {t("workflows.runSteps", { count: preflight.stepPreviews.length })}
                </span>
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
