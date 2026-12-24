import { type CSSProperties, type ReactNode } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import ResizeHandle from "@/core/components/layout/ResizeHandle";
import { useLayoutValue } from "@/core/preferences/LayoutPreferences";
import ConfirmDialog from "@/core/components/feedback/ConfirmDialog";
import { durationSeconds, isGitHubActiveStatus, normalizeGitHubStatus, type GitHubJob } from "@/core/github/github";
import { pipelineRefs, ProviderBadge } from "./PipelineShared";
import type { GitRef } from "@/core/types/git.types";
import { RunWorkflowDialog } from "./GitHubRunDialog";
import { useGitHubRuns } from "../hooks/use-github-runs";
import { GitHubRunList } from "./GitHubRunList";
import { GitHubRunDetail } from "./GitHubRunDetail";

export default function GitHubPipelines({
  repositoryPath,
  remoteName,
  remoteProject,
  projectUrl,
  instance,
  branch,
  refs,
  visible,
  refreshRevision,
  remoteFooter,
  onClose,
}: {
  repositoryPath: string;
  remoteName: string;
  remoteProject: string;
  projectUrl: string | null;
  instance: string;
  branch: string | null;
  refs: GitRef[];
  visible: boolean;
  refreshRevision: number;
  remoteFooter: ReactNode;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const [listSize, setListSize] = useLayoutValue("pipelineListSize");
  const {
    error,
    setError,
    actionError,
    setActionError,
    filter,
    workflowFilter,
    setWorkflowFilter,
    search,
    setSearch,
    pageNumber,
    setPageNumber,
    setChosen,
    setLogSelection,
    project,
    readBusy,
    writeBusy,
    uncertain,
    dispatchOpen,
    setDispatchOpen,
    cancelRun,
    setCancelRun,
    finishedDetails,
    rows,
    targetKey,
    list,
    visibleItems,
    selected,
    detail,
    logJob,
    log,
    repoWorkflows,
    busy,
    rateLimited,
    refreshNow,
    chooseFilter,
    actRun,
    rerunJob,
  } = useGitHubRuns({ branch, refreshRevision, visible, repositoryPath, remoteName, instance, onClose });

  const run = detail?.run ?? list?.page.items.find((r) => r.id === selected);
  const runStatus = run ? normalizeGitHubStatus(run.status, run.conclusion) : "";
  const displayedError = actionError ?? error;

  const stagesMap = new Map<string, GitHubJob[]>();
  for (const stage of detail?.stages ?? []) stagesMap.set(stage, []);
  for (const job of detail?.jobs ?? []) {
    const arr = stagesMap.get(job.stage) ?? [];
    arr.push(job);
    stagesMap.set(job.stage, arr);
  }
  const stageEntries = [...stagesMap];
  const singleStage = stageEntries.length === 1;

  const allJobStatuses = (detail?.jobs ?? []).map((j) => normalizeGitHubStatus(j.status, j.conclusion));
  const totalJobs = allJobStatuses.length;

  const focusJob =
    (detail?.jobs ?? []).find((j) => normalizeGitHubStatus(j.status, j.conclusion) === "failed") ??
    (detail?.jobs ?? []).find((j) => normalizeGitHubStatus(j.status, j.conclusion) === "running") ??
    detail?.jobs[0] ??
    null;

  const currentLogJob = logJob ? (detail?.jobs.find((j) => j.id === logJob.id) ?? logJob) : null;
  const currentLogStatus = currentLogJob ? normalizeGitHubStatus(currentLogJob.status, currentLogJob.conclusion) : "";
  const runDuration = run
    ? durationSeconds(
        run.run_started_at ?? run.created_at,
        isGitHubActiveStatus(run.status, run.conclusion) ? null : run.updated_at,
      )
    : null;
  const projectLabel = project?.key === targetKey ? project.value.full_name : remoteProject;

  return (
    <section className="gitlab-pipelines" aria-label={t("github.actionsTitle")} hidden={!visible}>
      <header className="pipelines-bar">
        <div className="pipelines-bar-left">
          <button type="button" className="pipelines-back" onClick={onClose} title={t("pipelines.returnToGraph")}>
            <Icon name="arrow-left" size={14} />
            {t("common.graph")}
            <kbd>Esc</kbd>
          </button>
          <span className="pipelines-divider" aria-hidden="true" />
          <div className="pipelines-breadcrumb">
            <h2>{t("pipelines.title")}</h2>
            <ProviderBadge provider="github" />
            {projectLabel && (
              <>
                <span className="pipelines-slash" aria-hidden="true">
                  /
                </span>
                <span className="pipelines-project" title={projectLabel}>
                  {projectLabel}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="pipelines-bar-actions">
          {(readBusy || list) && (
            <span
              className="pipelines-sync-pill"
              role="status"
              title={
                list && !readBusy
                  ? t("pipelines.updatedAt", {
                      time: list.updated.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
                    })
                  : undefined
              }
            >
              <span className={readBusy ? "pipelines-sync-dot is-busy" : "pipelines-sync-dot"} aria-hidden="true" />
              {readBusy
                ? t("common.refreshing")
                : list?.updated.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <button
            type="button"
            className="icon-button pipelines-bar-icon"
            disabled={busy || rateLimited}
            onClick={refreshNow}
            aria-label={t("common.refresh")}
            title={t("common.refresh")}
          >
            <Icon name="refresh-cw" size={14} />
          </button>
          <button
            type="button"
            className="primary pipelines-new-btn"
            disabled={busy || uncertain || rateLimited || repoWorkflows.length === 0}
            title={
              uncertain
                ? t("pipelines.refreshBeforeStarting")
                : repoWorkflows.length === 0
                  ? t("github.noWorkflowsFound")
                  : undefined
            }
            onClick={() => {
              setActionError(null);
              setDispatchOpen(true);
            }}
          >
            <Icon name="plus" size={13} />
            {t("github.runWorkflow")}
          </button>
        </div>
      </header>

      {displayedError && (
        <div className="gitlab-error" role="alert">
          {t(`github.error.${displayedError.code}`)}
          {displayedError.retryAfter ? ` ${t("pipelines.retryInSeconds", { seconds: displayedError.retryAfter })}` : ""}
          {displayedError.reason && <pre>{displayedError.reason}</pre>}
          <button
            type="button"
            className="icon-button"
            aria-label={t("common.dismissError")}
            onClick={() => {
              setError(null);
              setActionError(null);
            }}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
      )}
      {uncertain && (
        <p className="gitlab-error" role="alert">
          {t("pipelines.startUncertain")}
        </p>
      )}

      <div
        className="pipelines-body"
        aria-busy={readBusy}
        style={{ "--pipeline-list-size": `${listSize}%` } as CSSProperties}
      >
        <GitHubRunList
          filter={filter}
          branch={branch}
          writeBusy={writeBusy}
          chooseFilter={chooseFilter}
          repoWorkflows={repoWorkflows}
          workflowFilter={workflowFilter}
          setWorkflowFilter={setWorkflowFilter}
          setPageNumber={setPageNumber}
          setChosen={setChosen}
          setLogSelection={setLogSelection}
          search={search}
          setSearch={setSearch}
          rows={rows}
          list={list}
          readBusy={readBusy}
          visibleItems={visibleItems}
          detail={detail}
          finishedDetails={finishedDetails}
          targetKey={targetKey}
          selected={selected}
          pageNumber={pageNumber}
          busy={busy}
          remoteFooter={remoteFooter}
        />

        <ResizeHandle
          className="pipelines-resizer"
          label={t("layout.pipelineListWidth")}
          orientation="vertical"
          value={listSize}
          min={15}
          max={50}
          onChange={setListSize}
        />

        <GitHubRunDetail
          selected={selected}
          list={list}
          run={run}
          readBusy={readBusy}
          runStatus={runStatus}
          busy={busy}
          rateLimited={rateLimited}
          setCancelRun={setCancelRun}
          actRun={actRun}
          instance={instance}
          projectUrl={projectUrl}
          allJobStatuses={allJobStatuses}
          runDuration={runDuration}
          detail={detail}
          stageEntries={stageEntries}
          totalJobs={totalJobs}
          singleStage={singleStage}
          logJob={logJob}
          setLogSelection={setLogSelection}
          targetKey={targetKey}
          rerunJob={rerunJob}
          currentLogJob={currentLogJob}
          currentLogStatus={currentLogStatus}
          log={log}
          refreshNow={refreshNow}
          focusJob={focusJob}
        />
      </div>

      {dispatchOpen && (
        <RunWorkflowDialog
          repositoryPath={repositoryPath}
          remote={remoteName}
          refs={pipelineRefs(refs, remoteName)}
          branch={branch}
          workflows={repoWorkflows}
          initialWorkflowId={workflowFilter}
          busy={busy}
          error={actionError}
          onClose={() => setDispatchOpen(false)}
          onRun={(wfId, ref, inputs) => void actRun("dispatch", { workflowId: wfId, reference: ref, inputs })}
        />
      )}
      {cancelRun && (
        <ConfirmDialog
          title={t("pipelines.cancel")}
          description={t("pipelines.cancelConfirm", {
            id: cancelRun.run_number,
            ref: cancelRun.ref || cancelRun.sha.slice(0, 7),
          })}
          confirm={t("pipelines.cancel")}
          busy={busy}
          onClose={() => setCancelRun(null)}
          onConfirm={() => void actRun("cancel", { runId: cancelRun.id })}
        />
      )}
    </section>
  );
}
