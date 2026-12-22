import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import pipelinesApi from "../services/api";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import Skeleton from "@/core/components/feedback/Skeleton";
import ResizeHandle from "@/core/components/layout/ResizeHandle";
import { useLayoutValue } from "@/core/preferences/LayoutPreferences";
import GitLabJobLog from "./GitLabJobLog";
import ConfirmDialog from "@/core/components/feedback/ConfirmDialog";
import { showToast } from "@/core/components/feedback/Toasts";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { createGitLabQueue, pollDelay, type JobLog } from "@/core/gitlab/gitlab";
import {
  canCancelGitHubRun,
  canRerunFailedGitHubRun,
  canRerunGitHubJob,
  canRerunGitHubRun,
  durationSeconds,
  gitHubError,
  isGitHubActiveStatus,
  normalizeGitHubStatus,
  uncertainGitHubWrite,
  type GitHubError,
  type GitHubJob,
  type GitHubProject,
  type GitHubRun,
  type GitHubRunDetail,
  type GitHubRunPage,
  type GitHubTarget,
  type GitHubWorkflow,
} from "../utils/github";
import { formatDuration, pipelineFilters, pipelineRefs, ProviderBadge, ProviderLink, Status, useWindowFocus, type PipelineFilter } from "./PipelineShared";
import type { GitRef } from "@/core/types/git.types";
import { setBoundedDetails, setBoundedLogs, touchLru } from "../utils/finished-cache";
import { GitHubJobCard, GitHubStagesDag } from "./GitHubStages";
import { RunWorkflowDialog } from "./GitHubRunDialog";

type Loaded = {
  list: { key: string; page: GitHubRunPage; updated: Date };
  detail: { key: string; value: GitHubRunDetail } | null;
  log: { key: string; value: JobLog | null; error: GitHubError | null } | null;
};

export default function GitHubPipelines({
  repositoryPath,
  remoteName,
  remoteProject,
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
  const [error, setError] = useState<GitHubError | null>(null);
  const [actionError, setActionError] = useState<GitHubError | null>(null);
  const [filter, setFilter] = useState<PipelineFilter>(branch ? "branch" : "all");
  const [workflowFilter, setWorkflowFilter] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [chosen, setChosen] = useState<number | null>(null);
  const [logSelection, setLogSelection] = useState<{ target: string; runId: number; job: GitHubJob } | null>(null);
  const [project, setProject] = useState<{ key: string; value: GitHubProject } | null>(null);
  const [workflows, setWorkflows] = useState<{ key: string; items: GitHubWorkflow[] } | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tick, setTick] = useState(0);
  const [readBusy, setReadBusy] = useState(false);
  const [writeBusy, setWriteBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [cancelRun, setCancelRun] = useState<GitHubRun | null>(null);
  const focused = useWindowFocus();
  const queue = useRef(createGitLabQueue());
  const writing = useRef(false);
  const mounted = useRef(true);
  const retryAt = useRef(0);
  const finishedDetails = useRef(new Map<string, GitHubRunDetail>());
  const finishedLogs = useRef(new Map<string, JobLog>());
  const force = useRef(false);
  const rows = useRef<HTMLDivElement>(null);
  const lastList = useRef<{ key: string; tick: number; page: GitHubRunPage; updated: Date } | null>(null);
  const lastDetail = useRef<{ key: string; tick: number; value: GitHubRunDetail } | null>(null);
  const dispatchFollowups = useRef<number[]>([]);
  const prevFocused = useRef(true);
  const prevRefreshRevision = useRef(refreshRevision);

  const enabled = visible && focused;
  const targetKey = JSON.stringify({ path: repositoryPath, remote: remoteName, instance });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queue.current.invalidate();
      for (const id of dispatchFollowups.current) window.clearTimeout(id);
      dispatchFollowups.current = [];
    };
  }, []);
  useEffect(() => {
    if (!visible) {
      setDispatchOpen(false);
      setCancelRun(null);
      finishedLogs.current.clear();
      setLoaded((old) => (old?.log ? { ...old, log: null } : old));
    }
  }, [visible]);
  useEffect(() => { if (!branch && filter === "branch") setFilter("all"); }, [branch, filter]);
  // Reset per-remote state when switching remote.
  useEffect(() => {
    setPageNumber(1);
    setChosen(null);
    setLogSelection(null);
    setWorkflowFilter(null);
    setError(null);
    setActionError(null);
    retryAt.current = 0;
  }, [targetKey]);

  const branchParam = filter === "branch" ? branch ?? "" : "";
  const statusParam = filter === "running" || filter === "failed" ? filter : "";
  const listKey = JSON.stringify([targetKey, pageNumber, branchParam, statusParam, workflowFilter]);
  const list = loaded?.list.key === listKey ? loaded.list : null;
  const searchTerm = search.trim().toLowerCase();
  const visibleItems = (list?.page.items ?? []).filter((item) => {
    if (!searchTerm) return true;
    const idStr = String(item.run_number);
    return (item.title?.toLowerCase().includes(searchTerm) ?? false)
      || item.workflow_name.toLowerCase().includes(searchTerm)
      || item.ref.toLowerCase().includes(searchTerm)
      || item.sha.toLowerCase().includes(searchTerm)
      || idStr.includes(searchTerm)
      || `#${idStr}`.includes(searchTerm);
  });
  const selected = chosen ?? list?.page.items[0]?.id ?? null;
  const detailKey = `${targetKey}|${selected}`;
  const detail = loaded?.detail?.key === detailKey ? loaded.detail.value : null;
  const logJob = logSelection?.target === targetKey && logSelection.runId === selected ? logSelection.job : null;
  const logKey = logJob ? `${targetKey}|${logJob.id}` : "";
  const log = logJob && loaded?.log?.key === logKey ? loaded.log : null;
  const repoWorkflows = workflows?.key === targetKey ? workflows.items : [];

  function receiveError(cause: unknown) {
    const value = gitHubError(cause);
    if (value.retryAfter) retryAt.current = Date.now() + value.retryAfter * 1000;
    setError(value);
  }

  useEffect(() => {
    if (!enabled || !targetKey || writing.current || Date.now() < retryAt.current) {
      setReadBusy(false);
      return;
    }
    let canceled = false;
    setReadBusy(true);
    const target: GitHubTarget = JSON.parse(targetKey);
    const forced = force.current;
    force.current = false;
    void queue.current
      .run(
        async (current) => {
          let listed = lastList.current;
          const listDue =
            forced
            || listed?.key !== listKey
            || listed.tick !== tick
            || Date.now() - listed.updated.getTime() >= pollDelay(listed.page.items.some((r) => isGitHubActiveStatus(r.status, r.conclusion)));
          const [projectValue, workflowsValue, page] = await Promise.all([
            project?.key !== targetKey ? pipelinesApi.githubProject({ target }) : null,
            workflows?.key !== targetKey ? pipelinesApi.githubWorkflows({ target }).catch(() => []) : null,
            listDue
              ? pipelinesApi.githubRuns({
                  target,
                  pageNumber,
                  branch: branchParam,
                  status: statusParam,
                  workflowId: workflowFilter,
                })
              : null,
          ]);
          if (!current()) return null;
          if (projectValue) setProject({ key: targetKey, value: projectValue });
          if (workflowsValue) setWorkflows({ key: targetKey, items: workflowsValue });
          if (page) {
            const fresh = (listed = lastList.current = { key: listKey, tick, page, updated: new Date() });
            setLoaded((old) => ({ list: fresh, detail: old?.detail ?? null, log: old?.log ?? null }));
          }
          if (!listed) return null;

          const id = chosen ?? listed.page.items[0]?.id ?? null;
          let detailResult: Loaded["detail"] = null;
          let detailError: unknown = null;
          if (id) {
            const key = `${targetKey}|${id}`;
            const cached = touchLru(finishedDetails.current, key);
            const summary = listed.page.items.find((r) => r.id === id);
            const recent = lastDetail.current?.key === key && lastDetail.current.tick === tick ? lastDetail.current.value : null;
            if (
              cached
              && !forced
              && (!summary || (summary.status === cached.run.status && summary.conclusion === cached.run.conclusion))
            ) {
              detailResult = { key, value: cached };
            } else if (recent && !forced) {
              detailResult = { key, value: recent };
            } else {
              try {
                const value = await pipelinesApi.githubRunDetail({ target, runId: id });
                if (isGitHubActiveStatus(value.run.status, value.run.conclusion)) finishedDetails.current.delete(key);
                else setBoundedDetails(finishedDetails.current, key, value);
                lastDetail.current = { key, tick, value };
                detailResult = { key, value };
              } catch (cause) {
                detailError = cause;
              }
            }
          }

          let logResult: Loaded["log"] = null;
          if (logJob && logSelection?.runId === id && current()) {
            const key = `${targetKey}|${logJob.id}`;
            const freshJob = detailResult?.value.jobs.find((j) => j.id === logJob.id) ?? logJob;
            const jobActive = isGitHubActiveStatus(freshJob.status, freshJob.conclusion);
            const cached = touchLru(finishedLogs.current, key);
            if (cached && !forced) {
              logResult = { key, value: cached, error: null };
            } else if (jobActive) {
              logResult = { key, value: null, error: null };
            } else {
              try {
                const value = await pipelinesApi.githubJobLog({ target, jobId: logJob.id });
                setBoundedLogs(finishedLogs.current, key, value);
                logResult = { key, value, error: null };
              } catch (cause) {
                logResult = { key, value: null, error: gitHubError(cause) };
              }
            }
          }
          return { list: listed, detail: detailResult, log: logResult, detailError };
        },
        (value) => {
          if (!value) return;
          setLoaded((old) => ({
            list: value.list,
            detail: value.detail ?? (old?.detail?.key === `${targetKey}|${chosen ?? value.list.page.items[0]?.id}` ? old.detail : null),
            log: value.log?.error && old?.log?.key === value.log.key && old.log.value ? { ...old.log, error: value.log.error } : value.log,
          }));
          if (value.detailError) receiveError(value.detailError);
          else setError(null);
          if (value.log?.error?.retryAfter) receiveError(value.log.error);
          setActionError((current) => (current && uncertainGitHubWrite(current) ? null : current));
          setUncertain(false);
        },
        receiveError,
      )
      .finally(() => {
        if (!canceled) setReadBusy(false);
      });
    return () => {
      canceled = true;
      queue.current.invalidate();
    };
  }, [enabled, targetKey, listKey, chosen, logKey, tick]);

  const anyActive =
    !!list?.page.items.some((r) => isGitHubActiveStatus(r.status, r.conclusion))
    || (!!detail && isGitHubActiveStatus(detail.run.status, detail.run.conclusion));
  const watchingLiveJob = Boolean(
    logJob && isGitHubActiveStatus(
      (detail?.jobs.find((j) => j.id === logJob.id) ?? logJob).status,
      (detail?.jobs.find((j) => j.id === logJob.id) ?? logJob).conclusion,
    ),
  );

  // Refresh immediately when the window regains focus after >= 5 s, or when the local repo changes (push/fetch).
  useEffect(() => {
    const regained = focused && !prevFocused.current;
    prevFocused.current = focused;
    if (!regained || !visible || writing.current || readBusy || Date.now() < retryAt.current) return;
    const age = lastList.current ? Date.now() - lastList.current.updated.getTime() : Infinity;
    if (age >= 5000) {
      force.current = true;
      setTick((v) => v + 1);
    }
  }, [focused, visible, readBusy]);

  useEffect(() => {
    if (prevRefreshRevision.current === refreshRevision) return;
    prevRefreshRevision.current = refreshRevision;
    if (!enabled || writing.current || Date.now() < retryAt.current) return;
    force.current = true;
    setTick((v) => v + 1);
  }, [refreshRevision, enabled]);

  useEffect(() => {
    if (!enabled || dispatchOpen || cancelRun || readBusy) return;
    const delay = watchingLiveJob ? 6000 : pollDelay(anyActive);
    const timer = window.setTimeout(() => {
      if (!writing.current && Date.now() >= retryAt.current) setTick((v) => v + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [enabled, dispatchOpen, cancelRun, readBusy, anyActive, watchingLiveJob, tick]);

  const busy = readBusy || writeBusy;
  const rateLimited = Date.now() < retryAt.current;

  function refreshNow() {
    if (!busy && Date.now() >= retryAt.current) {
      force.current = true;
      setTick((v) => v + 1);
    }
  }

  function chooseFilter(next: PipelineFilter) {
    setFilter(next);
    setPageNumber(1);
    setChosen(null);
    setLogSelection(null);
  }

  useEffect(() => {
    if (!visible) return;
    const keys = (event: KeyboardEvent) => {
      const focus = document.activeElement;
      if (
        ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)
        && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.defaultPrevented
        && (!focus || focus === document.body || rows.current?.contains(focus))
        && !document.querySelector("dialog[open]")
      ) {
        if (!visibleItems.length) return;
        event.preventDefault();
        if (writeBusy) return;
        const index = visibleItems.findIndex((item) => item.id === selected);
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? visibleItems.length - 1
              : Math.max(0, Math.min(visibleItems.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
        if (next !== index) {
          setChosen(visibleItems[next].id);
          setLogSelection(null);
        }
        rows.current?.querySelectorAll<HTMLButtonElement>(".pipeline-row")[next]?.scrollIntoView({ block: "nearest" });
        return;
      }
      if (event.key !== "Escape" || event.defaultPrevented || dispatchOpen || cancelRun || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (logJob) setLogSelection(null);
      else onClose();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [visible, dispatchOpen, cancelRun, logJob, onClose, visibleItems, selected, writeBusy]);

  async function actRun(
    action: "cancel" | "rerun" | "rerun_failed" | "dispatch",
    opts: { runId?: number; workflowId?: number; reference?: string; inputs?: Record<string, string> } = {},
  ) {
    if (writing.current || readBusy || (action === "dispatch" && uncertain)) return;
    writing.current = true;
    setWriteBusy(true);
    setError(null);
    setActionError(null);
    try {
      await pipelinesApi.githubRunAction({
        target: JSON.parse(targetKey),
        action,
        runId: opts.runId ?? null,
        workflowId: opts.workflowId ?? null,
        reference: opts.reference ?? null,
        inputs: opts.inputs ?? null,
      });
      if (!mounted.current) return;
      if (opts.runId) finishedDetails.current.delete(`${targetKey}|${opts.runId}`);
      setDispatchOpen(false);
      setCancelRun(null);
      if (action === "dispatch") {
        setPageNumber(1);
        setChosen(null);
        setLogSelection(null);
        if (branch && opts.reference && opts.reference !== branch) setFilter("all");
        // GitHub dispatch returns 204 No Content and queues the run asynchronously: schedule short follow-up refreshes.
        for (const id of dispatchFollowups.current) window.clearTimeout(id);
        dispatchFollowups.current = [2500, 6500].map((ms) =>
          window.setTimeout(() => {
            if (mounted.current && !writing.current) {
              force.current = true;
              setTick((v) => v + 1);
            }
          }, ms),
        );
      }
      showToast({
        text: t(
          action === "dispatch"
            ? "github.workflowDispatched"
            : action === "cancel"
              ? "pipelines.cancelRequested"
              : "pipelines.retryRequested",
        ),
      });
    } catch (cause) {
      if (!mounted.current) return;
      const failure = gitHubError(cause);
      setActionError(failure);
      if (failure.retryAfter) retryAt.current = Date.now() + failure.retryAfter * 1000;
      if (action === "dispatch" && uncertainGitHubWrite(cause)) {
        setUncertain(true);
        setDispatchOpen(false);
      }
      setCancelRun(null);
    } finally {
      writing.current = false;
      if (mounted.current) {
        setWriteBusy(false);
        force.current = true;
        setTick((v) => v + 1);
      }
    }
  }

  async function rerunJob(job: GitHubJob) {
    if (writing.current || readBusy || !selected) return;
    writing.current = true;
    setWriteBusy(true);
    setError(null);
    setActionError(null);
    try {
      await pipelinesApi.githubJobAction({ target: JSON.parse(targetKey), action: "rerun", jobId: job.id });
      if (!mounted.current) return;
      finishedDetails.current.delete(`${targetKey}|${selected}`);
      finishedLogs.current.delete(`${targetKey}|${job.id}`);
      showToast({ text: t("pipelines.job.retryRequested", { name: job.name }) });
    } catch (cause) {
      if (!mounted.current) return;
      const failure = gitHubError(cause);
      setActionError(failure);
      if (failure.retryAfter) retryAt.current = Date.now() + failure.retryAfter * 1000;
    } finally {
      writing.current = false;
      if (mounted.current) {
        setWriteBusy(false);
        force.current = true;
        setTick((v) => v + 1);
      }
    }
  }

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
  const successCount = allJobStatuses.filter((s) => s === "success").length;
  const failedCount = allJobStatuses.filter((s) => s === "failed").length;
  const runningCount = allJobStatuses.filter((s) => s === "running").length;
  const pendingCount = allJobStatuses.filter((s) => ["pending", "created", "preparing", "waiting_for_resource"].includes(s)).length;
  const otherCount = Math.max(0, totalJobs - successCount - failedCount - runningCount - pendingCount);
  const progressText =
    failedCount > 0
      ? t("pipelines.progressFailed", { count: failedCount, done: successCount, total: totalJobs })
      : runningCount > 0 || pendingCount > 0
        ? t("pipelines.progressRunning", { running: runningCount, pending: pendingCount })
        : t("pipelines.progressCompleted", { done: successCount, total: totalJobs });

  const focusJob =
    (detail?.jobs ?? []).find((j) => normalizeGitHubStatus(j.status, j.conclusion) === "failed")
    ?? (detail?.jobs ?? []).find((j) => normalizeGitHubStatus(j.status, j.conclusion) === "running")
    ?? detail?.jobs[0]
    ?? null;

  const currentLogJob = logJob ? detail?.jobs.find((j) => j.id === logJob.id) ?? logJob : null;
  const currentLogStatus = currentLogJob ? normalizeGitHubStatus(currentLogJob.status, currentLogJob.conclusion) : "";
  const runDuration = run
    ? durationSeconds(run.run_started_at ?? run.created_at, isGitHubActiveStatus(run.status, run.conclusion) ? null : run.updated_at)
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
                <span className="pipelines-slash" aria-hidden="true">/</span>
                <span className="pipelines-project" title={projectLabel}>{projectLabel}</span>
              </>
            )}
          </div>
        </div>
        <div className="pipelines-bar-actions">
          {(readBusy || list) && (
            <span
              className="pipelines-sync-pill"
              role="status"
              title={list && !readBusy ? t("pipelines.updatedAt", { time: list.updated.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) }) : undefined}
            >
              <span className={readBusy ? "pipelines-sync-dot is-busy" : "pipelines-sync-dot"} aria-hidden="true" />
              {readBusy ? t("common.refreshing") : list?.updated.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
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
            title={uncertain ? t("pipelines.refreshBeforeStarting") : repoWorkflows.length === 0 ? t("github.noWorkflowsFound") : undefined}
            onClick={() => { setActionError(null); setDispatchOpen(true); }}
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
          <button type="button" className="icon-button" aria-label={t("common.dismissError")} onClick={() => { setError(null); setActionError(null); }}>
            <Icon name="x" size={12} />
          </button>
        </div>
      )}
      {uncertain && <p className="gitlab-error" role="alert">{t("pipelines.startUncertain")}</p>}

      <div className="pipelines-body" aria-busy={readBusy} style={{ "--pipeline-list-size": `${listSize}%` } as CSSProperties}>
        <nav className="pipelines-list" aria-label={t("pipelines.list")}>
          <div className="pipelines-sidebar-controls">
            <div className="pipelines-filter" role="group" aria-label={t("pipelines.filter.label")}>
              {pipelineFilters.map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={filter === value}
                  disabled={writeBusy || (value === "branch" && !branch)}
                  title={value === "branch" ? (branch ? `${t("pipelines.filter.currentBranch")} (${branch})` : t("pipelines.filter.currentBranch")) : t(label)}
                  onClick={() => chooseFilter(value)}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            {repoWorkflows.length > 1 && (
              <select
                className="pipelines-workflow-select"
                aria-label={t("github.filterByWorkflow")}
                disabled={writeBusy}
                value={workflowFilter ?? ""}
                onChange={(event) => {
                  const raw = event.target.value;
                  setWorkflowFilter(raw ? Number(raw) : null);
                  setPageNumber(1);
                  setChosen(null);
                  setLogSelection(null);
                }}
              >
                <option value="">{t("github.allWorkflows", { count: repoWorkflows.length })}</option>
                {repoWorkflows.map((wf) => (
                  <option key={wf.id} value={wf.id}>{wf.name}</option>
                ))}
              </select>
            )}
            <label className="pipelines-search">
              <Icon name="search" size={12} />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("pipelines.searchPlaceholder")}
                aria-label={t("pipelines.searchPlaceholder")}
                autoComplete="off"
                spellCheck={false}
              />
              {search && (
                <button
                  type="button"
                  className="icon-button pipelines-search-clear"
                  onClick={() => setSearch("")}
                  aria-label={t("pipelines.searchClear")}
                  title={t("pipelines.searchClear")}
                >
                  <Icon name="x" size={11} />
                </button>
              )}
            </label>
          </div>

          <div className="pipelines-rows" ref={rows}>
            {!list && readBusy && <Skeleton rows={6} label={t("pipelines.loading")} />}
            {visibleItems.map((item) => {
              const itemStatus = normalizeGitHubStatus(item.status, item.conclusion);
              const cachedDetail = detail?.run.id === item.id ? detail : finishedDetails.current.get(`${targetKey}|${item.id}`);
              const rowJobs = cachedDetail ? cachedDetail.jobs.slice(0, 12) : null;
              return (
                <button
                  type="button"
                  className="pipeline-row"
                  key={item.id}
                  aria-pressed={selected === item.id}
                  disabled={writeBusy}
                  onClick={() => { setChosen(item.id); setLogSelection(null); }}
                >
                  <span className="pipeline-row-status"><Status status={itemStatus} compact size={14} /></span>
                  <span className="pipeline-row-text">
                    <span className="pipeline-row-title" title={item.title ?? item.workflow_name}>{item.title ?? item.workflow_name}</span>
                    <small>
                      <span className="pipeline-row-meta">
                        <span className="pipeline-workflow-tag" title={item.workflow_name}>{item.workflow_name}</span>
                        {item.ref && <code className="pipeline-ref-tag">{item.ref}</code>}
                        <span className="pipeline-row-id">#{item.run_number}</span>
                      </span>
                      <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString(locale)}>
                        {formatRelativeTime(Date.parse(item.created_at), locale)}
                      </time>
                    </small>
                    {rowJobs && rowJobs.length > 0 && (
                      <span className="pipeline-row-pips" aria-hidden="true">
                        {rowJobs.map((j) => (
                          <span key={j.id} className="pipeline-row-pip" data-status={normalizeGitHubStatus(j.status, j.conclusion)} />
                        ))}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
            {list && !list.page.items.length && (
              <div className="pipelines-empty">
                <p>{filter === "branch" && branch ? t("pipelines.noneOnBranch", { branch }) : t("pipelines.noneForFilters")}</p>
                {filter !== "all" && <button type="button" onClick={() => chooseFilter("all")}>{t("common.showAll")}</button>}
              </div>
            )}
            {list && list.page.items.length > 0 && !visibleItems.length && (
              <div className="pipelines-empty">
                <p>{t("common.noResultsFor", { query: search })}</p>
                <button type="button" onClick={() => setSearch("")}>{t("pipelines.searchClear")}</button>
              </div>
            )}
          </div>

          <footer className="pipelines-footer">
            {(pageNumber > 1 || list?.page.nextPage) && (
              <div className="pipelines-pagination">
                <button
                  type="button"
                  disabled={busy || pageNumber <= 1}
                  onClick={() => { setPageNumber((v) => v - 1); setChosen(null); setLogSelection(null); }}
                >
                  {t("common.previous")}
                </button>
                <span>{t("pipelines.page", { number: pageNumber })}</span>
                <button
                  type="button"
                  disabled={busy || !list?.page.nextPage}
                  onClick={() => { setPageNumber(list!.page.nextPage!); setChosen(null); setLogSelection(null); }}
                >
                  {t("common.next")}
                </button>
              </div>
            )}
            {remoteFooter}
          </footer>
        </nav>

        <ResizeHandle className="pipelines-resizer" label={t("layout.pipelineListWidth")} orientation="vertical" value={listSize} min={15} max={50} onChange={setListSize} />

        <div className="pipeline-detail" aria-label={t("pipelines.details")}>
          {!selected && list && (
            <div className="pipelines-empty">
              <Icon name="workflow" size={24} />
              <p>{t("pipelines.selectPipeline")}</p>
            </div>
          )}
          {selected && !run && readBusy && <Skeleton rows={5} label={t("pipelines.loadingDetails")} />}
          {run && (
            <>
              <header className="pipeline-summary">
                <div className="pipeline-summary-top">
                  <div className="pipeline-summary-heading">
                    <div className="pipeline-summary-kicker">
                      <span className="pipeline-summary-num">{run.workflow_name} #{run.run_number}</span>
                      <Status status={runStatus} />
                      {run.event && <span className="pipeline-meta-chip"><code>{run.event}</code></span>}
                    </div>
                    <h3 className="pipeline-summary-title" title={run.title ?? run.workflow_name}>
                      {run.title ?? run.workflow_name}
                    </h3>
                  </div>
                  <div className="pipeline-actions">
                    {canCancelGitHubRun(run.status, run.conclusion) && (
                      <button type="button" className="pipeline-action-btn is-danger" disabled={busy || rateLimited} onClick={() => setCancelRun(run)}>
                        <Icon name="x" size={12} />
                        {t("pipelines.cancel")}
                      </button>
                    )}
                    {canRerunFailedGitHubRun(run.status, run.conclusion) && (
                      <button type="button" className="pipeline-action-btn" disabled={busy || rateLimited} onClick={() => void actRun("rerun_failed", { runId: run.id })}>
                        <Icon name="refresh-cw" size={12} />
                        {t("pipelines.retryFailedJobs")}
                      </button>
                    )}
                    {canRerunGitHubRun(run.status, run.conclusion) && (
                      <button type="button" className="pipeline-action-btn" disabled={busy || rateLimited} onClick={() => void actRun("rerun", { runId: run.id })}>
                        <Icon name="refresh-cw" size={12} />
                        {t("github.rerunAll")}
                      </button>
                    )}
                    <ProviderLink provider="github" instance={instance} url={run.html_url} className="pipeline-action-btn">
                      {t("github.openInGithub")}
                    </ProviderLink>
                  </div>
                </div>
                <div className="pipeline-meta-chips">
                  {run.ref && <span className="pipeline-meta-chip"><Icon name="git-branch" size={11} /><code>{run.ref}</code></span>}
                  <span className="pipeline-meta-chip"><code>{run.sha.slice(0, 8)}</code></span>
                  {run.actor && <span className="pipeline-meta-text">@{run.actor}</span>}
                  <span className="pipeline-meta-text">
                    · <time dateTime={run.created_at} title={new Date(run.created_at).toLocaleString(locale)}>
                      {formatRelativeTime(Date.parse(run.created_at), locale)}
                    </time>
                  </span>
                </div>
                {detail && totalJobs > 0 && (
                  <div className="pipeline-progress">
                    <div className="pipeline-progress-track" aria-hidden="true">
                      {successCount > 0 && <span className="pipeline-progress-seg" data-status="success" style={{ width: `${(successCount / totalJobs) * 100}%` }} />}
                      {failedCount > 0 && <span className="pipeline-progress-seg" data-status="failed" style={{ width: `${(failedCount / totalJobs) * 100}%` }} />}
                      {runningCount > 0 && <span className="pipeline-progress-seg" data-status="running" style={{ width: `${(runningCount / totalJobs) * 100}%` }} />}
                      {pendingCount > 0 && <span className="pipeline-progress-seg" data-status="pending" style={{ width: `${(pendingCount / totalJobs) * 100}%` }} />}
                      {otherCount > 0 && <span className="pipeline-progress-seg" data-status="skipped" style={{ width: `${(otherCount / totalJobs) * 100}%` }} />}
                    </div>
                    <span className="pipeline-progress-label">
                      {progressText}
                      {runDuration !== null ? ` · ${formatDuration(runDuration)}` : ""}
                    </span>
                  </div>
                )}
              </header>

              {!detail ? (
                <Skeleton rows={3} label={t("pipelines.loadingDetails")} />
              ) : (
                <>
                  <section className="pipeline-dag-section" aria-label={t("pipelines.stagesAndJobs")}>
                    {stageEntries.length > 0 && totalJobs > 0 ? (
                      <>
                        <div className="pipeline-dag-header">
                          <span className="pipeline-dag-label">
                            {singleStage
                              ? t("github.jobsCount", { count: totalJobs })
                              : t("pipelines.stageFlow", { count: stageEntries.length })}
                          </span>
                          <span className="pipeline-dag-hint">{t(logJob ? "pipelines.closeJobHint" : "pipelines.selectJob")}</span>
                        </div>
                        {singleStage ? (
                          <div className="pipeline-jobs-grid">
                            {stageEntries[0][1].map((job) => (
                              <GitHubJobCard
                                key={job.id}
                                job={job}
                                selected={logJob?.id === job.id}
                                disabled={busy || rateLimited}
                                onSelect={() => setLogSelection(logJob?.id === job.id ? null : { target: targetKey, runId: run.id, job })}
                                onRerun={() => void rerunJob(job)}
                              />
                            ))}
                          </div>
                        ) : (
                          <GitHubStagesDag
                            stages={stageEntries}
                            logJobId={logJob?.id ?? null}
                            disabled={busy || rateLimited}
                            onSelectJob={(job) => setLogSelection(logJob?.id === job.id ? null : { target: targetKey, runId: run.id, job })}
                            onRerunJob={(job) => void rerunJob(job)}
                          />
                        )}
                      </>
                    ) : (
                      <p className="pipelines-empty">{t("pipelines.noJobs")}</p>
                    )}
                  </section>

                  {currentLogJob ? (
                    <GitLabJobLog
                      key={currentLogJob.id}
                      name={currentLogJob.name}
                      stage={singleStage ? (currentLogJob.runner_name ?? undefined) : currentLogJob.stage}
                      live={isGitHubActiveStatus(currentLogJob.status, currentLogJob.conclusion)}
                      status={<Status status={currentLogStatus} compact size={13} />}
                      jobLink={
                        <ProviderLink provider="github" instance={instance} url={currentLogJob.html_url}>
                          {t("github.openJobInGithub")}
                        </ProviderLink>
                      }
                      extraActions={
                        canRerunGitHubJob(currentLogJob.status, currentLogJob.conclusion) ? (
                          <button
                            type="button"
                            className="job-log-btn"
                            disabled={busy || rateLimited}
                            onClick={() => void rerunJob(currentLogJob)}
                          >
                            <Icon name="refresh-cw" size={11} />
                            {t("github.rerunJob")}
                          </button>
                        ) : null
                      }
                      log={log?.value ?? null}
                      error={log?.error ?? null}
                      errorPrefix="github"
                      steps={currentLogJob.steps}
                      busy={busy}
                      onRefresh={refreshNow}
                      onClose={() => setLogSelection(null)}
                    />
                  ) : (
                    totalJobs > 0 && (
                      <div className="pipeline-log-empty">
                        <div className="pipeline-log-empty-icon"><Icon name="terminal" size={16} /></div>
                        <h4>{t("pipelines.noLogOpen")}</h4>
                        <p>{t("pipelines.selectJob")}</p>
                        {focusJob && (
                          <button
                            type="button"
                            className="pipeline-action-btn"
                            onClick={() => setLogSelection({ target: targetKey, runId: run.id, job: focusJob })}
                          >
                            {t("pipelines.openJobLog", { name: focusJob.name })}
                          </button>
                        )}
                      </div>
                    )
                  )}
                </>
              )}
            </>
          )}
        </div>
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
          description={t("pipelines.cancelConfirm", { id: cancelRun.run_number, ref: cancelRun.ref || cancelRun.sha.slice(0, 7) })}
          confirm={t("pipelines.cancel")}
          busy={busy}
          onClose={() => setCancelRun(null)}
          onConfirm={() => void actRun("cancel", { runId: cancelRun.id })}
        />
      )}
    </section>
  );
}
