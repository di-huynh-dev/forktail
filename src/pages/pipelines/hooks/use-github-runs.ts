import { useEffect, useRef, useState } from "react";
import {
  gitHubError,
  isGitHubActiveStatus,
  type GitHubError,
  type GitHubJob,
  type GitHubProject,
  type GitHubRun,
  type GitHubRunDetail,
  type GitHubRunPage,
  type GitHubTarget,
  type GitHubWorkflow,
} from "@/core/github/github";
import { uncertainWrite } from "@/core/hosting/hosting";
import { type PipelineFilter, useWindowFocus } from "../components/PipelineShared";
import type { GitHubLoaded } from "../types/pipelines.types";
import { createGitLabQueue, pollDelay, type JobLog } from "@/core/gitlab/gitlab";
import pipelinesApi from "../services/api";
import { setBoundedDetails, setBoundedLogs, touchLru } from "../utils/finished-cache";
import { usePipelineListKeys } from "./use-pipeline-list-keys";
import { useGitHubRunActions } from "./use-github-run-actions";

export function useGitHubRuns({
  branch,
  refreshRevision,
  visible,
  repositoryPath,
  remoteName,
  instance,
  onClose,
}: {
  branch: string | null;
  refreshRevision: number;
  visible: boolean;
  repositoryPath: string;
  remoteName: string;
  instance: string;
  onClose: () => void;
}) {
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
  const [loaded, setLoaded] = useState<GitHubLoaded | null>(null);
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
  useEffect(() => {
    if (!branch && filter === "branch") setFilter("all");
  }, [branch, filter]);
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

  const branchParam = filter === "branch" ? (branch ?? "") : "";
  const statusParam = filter === "running" || filter === "failed" ? filter : "";
  const listKey = JSON.stringify([targetKey, pageNumber, branchParam, statusParam, workflowFilter]);
  const list = loaded?.list.key === listKey ? loaded.list : null;
  const searchTerm = search.trim().toLowerCase();
  const visibleItems = (list?.page.items ?? []).filter((item) => {
    if (!searchTerm) return true;
    const idStr = String(item.run_number);
    return (
      (item.title?.toLowerCase().includes(searchTerm) ?? false) ||
      item.workflow_name.toLowerCase().includes(searchTerm) ||
      item.ref.toLowerCase().includes(searchTerm) ||
      item.sha.toLowerCase().includes(searchTerm) ||
      idStr.includes(searchTerm) ||
      `#${idStr}`.includes(searchTerm)
    );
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
            forced ||
            listed?.key !== listKey ||
            listed.tick !== tick ||
            Date.now() - listed.updated.getTime() >=
              pollDelay(listed.page.items.some((r) => isGitHubActiveStatus(r.status, r.conclusion)));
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
          let detailResult: GitHubLoaded["detail"] = null;
          let detailError: unknown = null;
          if (id) {
            const key = `${targetKey}|${id}`;
            const cached = touchLru(finishedDetails.current, key);
            const summary = listed.page.items.find((r) => r.id === id);
            const recent =
              lastDetail.current?.key === key && lastDetail.current.tick === tick ? lastDetail.current.value : null;
            if (
              cached &&
              !forced &&
              (!summary || (summary.status === cached.run.status && summary.conclusion === cached.run.conclusion))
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

          let logResult: GitHubLoaded["log"] = null;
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
            detail:
              value.detail ??
              (old?.detail?.key === `${targetKey}|${chosen ?? value.list.page.items[0]?.id}` ? old.detail : null),
            log:
              value.log?.error && old?.log?.key === value.log.key && old.log.value
                ? { ...old.log, error: value.log.error }
                : value.log,
          }));
          if (value.detailError) receiveError(value.detailError);
          else setError(null);
          if (value.log?.error?.retryAfter) receiveError(value.log.error);
          setActionError((current) => (current && uncertainWrite(current) ? null : current));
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
    !!list?.page.items.some((r) => isGitHubActiveStatus(r.status, r.conclusion)) ||
    (!!detail && isGitHubActiveStatus(detail.run.status, detail.run.conclusion));
  const watchingLiveJob = Boolean(
    logJob &&
    isGitHubActiveStatus(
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

  usePipelineListKeys({
    active: visible,
    listActive: true,
    blocked: dispatchOpen || !!cancelRun,
    rows,
    visibleItems,
    selected,
    writeBusy,
    onSelect: (id) => {
      setChosen(id);
      setLogSelection(null);
    },
    onEscape: () => {
      if (logJob) setLogSelection(null);
      else onClose();
    },
  });
  const { actRun, rerunJob } = useGitHubRunActions({
    writing,
    readBusy,
    uncertain,
    setWriteBusy,
    setError,
    setActionError,
    targetKey,
    mounted,
    finishedDetails,
    setDispatchOpen,
    setCancelRun,
    setPageNumber,
    setChosen,
    setLogSelection,
    branch,
    setFilter,
    dispatchFollowups,
    force,
    setTick,
    retryAt,
    setUncertain,
    selected,
    finishedLogs,
  });
  return {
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
  };
}
