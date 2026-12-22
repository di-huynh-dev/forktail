import { Icon } from "@/core/components/icon/WorkspaceControls";
import { type WorkflowDefinition, type WorkflowRunSnapshot, type WorkflowTemplateKey, workflowChainNodes } from "../utils/workflows";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { branchColorIndex } from "@/core/git/graph";
import type { CSSProperties, Dispatch, SetStateAction } from "react";
import { useI18n } from "@/core/i18n/i18n";
import type { PanelMode } from "../types/workflows.types";

export function WorkflowList({ runSnapshot, onOpenConflicts, runBusy, setSelectedWorkflowId, setMode, resumePaused, abortActive, loading, workflows, openNewWorkflow, toggleFavorite, openEditWorkflow, removeWorkflow, openPreflight }: {
  runSnapshot: WorkflowRunSnapshot | null;
  onOpenConflicts: () => void;
  runBusy: boolean;
  setSelectedWorkflowId: Dispatch<SetStateAction<string | null>>;
  setMode: Dispatch<SetStateAction<PanelMode>>;
  resumePaused: () => Promise<void>;
  abortActive: () => Promise<void>;
  loading: boolean;
  workflows: WorkflowDefinition[];
  openNewWorkflow: (template?: WorkflowTemplateKey) => void;
  toggleFavorite: (wf: WorkflowDefinition) => Promise<void>;
  openEditWorkflow: (wf: WorkflowDefinition) => void;
  removeWorkflow: (wf: WorkflowDefinition) => Promise<void>;
  openPreflight: (workflowId: string, overrideTag?: string) => Promise<void>;
}) {
  const { t, locale } = useI18n();
  return (
    <>
      {runSnapshot &&
        (runSnapshot.status === "pausedConflict" ||
          runSnapshot.status === "running" ||
          runSnapshot.status === "failed") && (
          <div
            className={`workflows-active-banner${
              runSnapshot.status === "pausedConflict"
                ? " is-conflict"
                : runSnapshot.status === "failed"
                  ? " is-failed"
                  : ""
            }`}
          >
            <div className="workflows-active-info">
              <span className="workflows-active-title">
                <Icon
                  name={
                    runSnapshot.status === "pausedConflict"
                      ? "triangle-alert"
                      : "zap"
                  }
                  size={14}
                />
                <span>
                  {runSnapshot.workflowName} —{" "}
                  {t(`workflows.status.${runSnapshot.status}`)}
                </span>
              </span>
              <span className="workflows-active-sub">
                {runSnapshot.status === "pausedConflict"
                  ? t("workflows.conflictHint", {
                      count: runSnapshot.conflictFiles.length,
                    })
                  : runSnapshot.error ??
                    t("workflows.stepProgress", {
                      current: runSnapshot.currentStep + 1,
                      total: runSnapshot.steps.length,
                    })}
              </span>
            </div>
            <div className="workflows-active-actions">
              {runSnapshot.status === "pausedConflict" && (
                <>
                  <button
                    type="button"
                    className="workflows-btn"
                    onClick={onOpenConflicts}
                  >
                    {t("workflows.openConflicts")}
                  </button>
                  <button
                    type="button"
                    className="workflows-btn primary"
                    disabled={runBusy}
                    onClick={() => {
                      setSelectedWorkflowId(runSnapshot.workflowId);
                      setMode("runner");
                      void resumePaused();
                    }}
                  >
                    <Icon name="play" size={12} />
                    <span>{t("workflows.resume")}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className="workflows-btn"
                onClick={() => {
                  setSelectedWorkflowId(runSnapshot.workflowId);
                  setMode("runner");
                }}
              >
                {t("workflows.viewRun")}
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

      {!loading && workflows.length === 0 ? (
        <div className="workflows-empty">
          <Icon name="zap" size={24} />
          <h3>{t("workflows.emptyTitle")}</h3>
          <p>{t("workflows.emptyDescription")}</p>
          <div className="workflows-templates">
            <button
              type="button"
              className="workflow-template-card"
              onClick={() => openNewWorkflow("promote-int-main")}
            >
              <span className="workflow-template-title">dev → int → main + Tag</span>
              <span className="workflow-template-desc">
                {t("workflows.template.promoteIntMain")}
              </span>
            </button>
            <button
              type="button"
              className="workflow-template-card"
              onClick={() => openNewWorkflow("promote-uat-prod")}
            >
              <span className="workflow-template-title">dev → uat → prod</span>
              <span className="workflow-template-desc">
                {t("workflows.template.promoteUatProd")}
              </span>
            </button>
            <button
              type="button"
              className="workflow-template-card"
              onClick={() => openNewWorkflow("quick-tag")}
            >
              <span className="workflow-template-title">Release Tag SemVer</span>
              <span className="workflow-template-desc">
                {t("workflows.template.quickTag")}
              </span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="workflows-list">
            {workflows.map((wf) => {
              const chain = workflowChainNodes(wf.steps);
              return (
                <article className="workflow-card" key={wf.id}>
                  <div className="workflow-card-top">
                    <div className="workflow-card-meta">
                      <div className="workflow-title-row">
                        <button
                          type="button"
                          className={`workflow-fav-btn${wf.favorite ? " is-fav" : ""}`}
                          title={t("workflows.toggleFavorite")}
                          aria-label={t("workflows.toggleFavorite")}
                          onClick={() => void toggleFavorite(wf)}
                        >
                          <Icon name="star" size={14} />
                        </button>
                        <span className="workflow-name">{wf.name}</span>
                        <span
                          className={`workflow-scope-badge${
                            wf.scope === "shared"
                              ? " is-shared"
                              : wf.scope === "global"
                                ? " is-global"
                                : ""
                          }`}
                        >
                          {wf.scope === "shared"
                            ? ".forktail/workflows.json"
                            : t(`workflows.scope.${wf.scope}`)}
                        </span>
                      </div>
                      <div className="workflow-sub">
                        <span>{t("workflows.stepsCount", { count: wf.steps.length })}</span>
                        {wf.guardrails.autoStash && (
                          <span>· {t("workflows.guardrails.autoStashShort")}</span>
                        )}
                        {wf.guardrails.restoreBranch && (
                          <span>· {t("workflows.guardrails.restoreBranchShort")}</span>
                        )}
                        {wf.lastRunAt && (
                          <span>
                            · {t("workflows.lastRun")}{" "}
                            {formatRelativeTime(wf.lastRunAt * 1000, locale)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="workflow-card-actions">
                      <button
                        type="button"
                        className="workflows-btn sm"
                        onClick={() => openEditWorkflow(wf)}
                      >
                        <Icon name="square-pen" size={12} />
                        <span>{t("common.edit")}</span>
                      </button>
                      <button
                        type="button"
                        className="workflows-btn sm icon-only"
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                        onClick={() => void removeWorkflow(wf)}
                      >
                        <Icon name="trash-2" size={12} />
                      </button>
                      <button
                        type="button"
                        className="workflows-btn primary sm"
                        onClick={() => void openPreflight(wf.id)}
                      >
                        <Icon name="play" size={11} />
                        <span>{t("workflows.run")}</span>
                      </button>
                    </div>
                  </div>

                  {chain.length > 0 && (
                    <div className="workflow-chain">
                      {chain.map((node, idx) => (
                        <span key={`${node.kind}-${node.label}-${idx}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {idx > 0 && <span className="workflow-arrow">→</span>}
                          <span
                            className={`workflow-node ${node.kind}`}
                            style={
                              node.kind === "branch"
                                ? ({ "--lane": `var(--lane-${branchColorIndex(node.label)})` } as CSSProperties)
                                : undefined
                            }
                          >
                            {node.kind === "tag" && <Icon name="tag" size={10} />}
                            {node.kind === "command" && <Icon name="terminal" size={10} />}
                            {node.label}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Quick template creation bar */}
          <div className="workflow-add-steps">
            <span className="workflow-hint" style={{ alignSelf: "center", marginRight: 4 }}>
              {t("workflows.fromTemplate")}:
            </span>
            <button
              type="button"
              className="workflows-btn sm"
              onClick={() => openNewWorkflow("promote-int-main")}
            >
              + dev → int → main + Tag
            </button>
            <button
              type="button"
              className="workflows-btn sm"
              onClick={() => openNewWorkflow("promote-uat-prod")}
            >
              + dev → uat → prod
            </button>
            <button
              type="button"
              className="workflows-btn sm"
              onClick={() => openNewWorkflow("quick-tag")}
            >
              + Release Tag SemVer
            </button>
          </div>
        </>
      )}
    </>
  );
}
