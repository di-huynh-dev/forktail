import { useId } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { type WorkflowDefinition, type WorkflowRunSnapshot } from "../utils/workflows";
import "./Workflows.css";
import type { GitRef } from "@/core/types/git.types";
import { WorkflowRunView } from "./WorkflowRunView";
import { WorkflowPreflight } from "./WorkflowPreflight";
import { WorkflowBuilder } from "./WorkflowBuilder";
import { WorkflowList } from "./WorkflowList";
import { useWorkflowsPanel } from "../hooks/use-workflows-panel";

export default function WorkflowsPanel({
  repositoryPath,
  repositoryName,
  branch,
  refs,
  visible,
  launchWorkflowId,
  onLaunchHandled,
  onRefresh,
  onOpenConflicts,
  onWorkflowsChange,
  onRunStateChange,
  onClose,
}: {
  repositoryPath: string;
  repositoryName: string;
  branch: string | null;
  refs: GitRef[];
  visible: boolean;
  launchWorkflowId: string | null;
  onLaunchHandled?: () => void;
  onRefresh: () => void;
  onOpenConflicts: () => void;
  onWorkflowsChange?: (workflows: WorkflowDefinition[]) => void;
  onRunStateChange?: (snapshot: WorkflowRunSnapshot | null) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const branchListId = useId();

  const {
    mode,
    setMode,
    workflows,
    loading,
    draft,
    setDraft,
    draftError,
    saving,
    setSelectedWorkflowId,
    preflight,
    preflightLoading,
    preflightError,
    tagInput,
    setTagInput,
    commandsApproved,
    setCommandsApproved,
    runSnapshot,
    runBusy,
    branchNames,
    openPreflight,
    openNewWorkflow,
    openEditWorkflow,
    saveDraft,
    toggleFavorite,
    removeWorkflow,
    startExecution,
    resumePaused,
    retryFailed,
    abortActive,
    updateStep,
    addStep,
    removeStep,
    showingLiveRun,
    canLaunch,
  } = useWorkflowsPanel({
    refs,
    repositoryPath,
    onWorkflowsChange,
    onRunStateChange,
    visible,
    onRefresh,
    onClose,
    launchWorkflowId,
    onLaunchHandled,
    branch,
  });

  return (
    <section className="workflows-view" hidden={!visible} aria-label={t("workflows.title")}>
      <datalist id={branchListId}>
        {branchNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {/* Top Bar */}
      <header className="workflows-bar">
        <div className="workflows-bar-left">
          <button
            type="button"
            className="workflows-back"
            onClick={() => (mode === "list" ? onClose() : setMode("list"))}
          >
            <Icon name="arrow-left" size={14} />
            <span>{mode === "list" ? t("common.back") : t("workflows.title")}</span>
            <kbd>Esc</kbd>
          </button>
          <span className="workflows-divider" aria-hidden="true" />
          <div className="workflows-breadcrumb">
            <h2>
              <Icon name="zap" size={15} />
              <span>
                {mode === "builder"
                  ? t("workflows.editorTitle")
                  : mode === "runner"
                    ? (preflight?.workflowName ?? runSnapshot?.workflowName ?? t("workflows.title"))
                    : t("workflows.title")}
              </span>
            </h2>
            <span className="pipelines-slash">/</span>
            <span className="pipelines-project">{repositoryName}</span>
            {branch && (
              <span className="workflows-branch-chip">
                <Icon name="git-branch" size={11} />
                {branch}
              </span>
            )}
          </div>
        </div>

        <div className="workflows-bar-actions">
          {mode === "list" && (
            <button type="button" className="workflows-btn primary" onClick={() => openNewWorkflow()}>
              <Icon name="plus" size={13} />
              <span>{t("workflows.new")}</span>
            </button>
          )}
          {mode === "builder" && (
            <>
              <button type="button" className="workflows-btn" onClick={() => setMode("list")}>
                {t("common.cancel")}
              </button>
              <button type="button" className="workflows-btn" disabled={saving} onClick={() => void saveDraft(false)}>
                {t("common.save")}
              </button>
              <button
                type="button"
                className="workflows-btn primary"
                disabled={saving}
                onClick={() => void saveDraft(true)}
              >
                <Icon name="play" size={12} />
                <span>{t("workflows.saveAndRun")}</span>
              </button>
            </>
          )}
        </div>
      </header>

      <div className="workflows-scroll">
        <div className="workflows-container">
          {/* LIST MODE */}
          {mode === "list" && (
            <WorkflowList
              runSnapshot={runSnapshot}
              onOpenConflicts={onOpenConflicts}
              runBusy={runBusy}
              setSelectedWorkflowId={setSelectedWorkflowId}
              setMode={setMode}
              resumePaused={resumePaused}
              abortActive={abortActive}
              loading={loading}
              workflows={workflows}
              openNewWorkflow={openNewWorkflow}
              toggleFavorite={toggleFavorite}
              openEditWorkflow={openEditWorkflow}
              removeWorkflow={removeWorkflow}
              openPreflight={openPreflight}
            />
          )}

          {/* BUILDER MODE */}
          {mode === "builder" && draft && (
            <WorkflowBuilder
              draftError={draftError}
              draft={draft}
              setDraft={setDraft}
              removeStep={removeStep}
              updateStep={updateStep}
              branchListId={branchListId}
              addStep={addStep}
            />
          )}

          {/* PRE-FLIGHT & RUNNER MODE */}
          {mode === "runner" && !showingLiveRun && (
            <WorkflowPreflight
              preflightLoading={preflightLoading}
              preflightError={preflightError}
              preflight={preflight}
              tagInput={tagInput}
              setTagInput={setTagInput}
              commandsApproved={commandsApproved}
              setCommandsApproved={setCommandsApproved}
              setMode={setMode}
              canLaunch={canLaunch}
              startExecution={startExecution}
            />
          )}

          {/* LIVE EXECUTION / PAUSED / COMPLETED VIEW */}
          {showingLiveRun && runSnapshot && (
            <WorkflowRunView
              runSnapshot={runSnapshot}
              onOpenConflicts={onOpenConflicts}
              runBusy={runBusy}
              resumePaused={resumePaused}
              abortActive={abortActive}
              retryFailed={retryFailed}
              setMode={setMode}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </section>
  );
}
