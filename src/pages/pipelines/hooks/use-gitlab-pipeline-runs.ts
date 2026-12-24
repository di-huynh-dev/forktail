import { useEffect, useRef, useState } from "react";
import {
  activeStatus,
  createGitLabQueue,
  gitLabError,
  pollDelay,
  type GitLabError,
  type GitLabNotificationPreferences,
  type GitLabProject,
  type GitLabTarget,
  type JobAction,
  type JobLog,
  type Pipeline,
  type PipelineDetail,
  type PipelineJob,
  type PipelinePage,
  type PipelineVariable,
} from "@/core/gitlab/gitlab";
import { uncertainWrite, type HostRemote } from "@/core/hosting/hosting";
import { type PipelineFilter, useWindowFocus } from "../components/PipelineShared";
import type { GitLabLoaded, PipelineJumpTarget } from "../types/pipelines.types";
import pipelinesApi from "../services/api";
import { syncObservedPipelineDetail, syncObservedPipelineList, watchPipeline } from "../services/gitlab-notifications";
import { setBoundedDetails, setBoundedLogs, touchLru } from "../utils/finished-cache";
import { usePipelineListKeys } from "./use-pipeline-list-keys";
import { showToast } from "@/core/components/feedback/Toasts";
import { useI18n } from "@/core/i18n/i18n";

export function useGitLabPipelineRuns({
  branch,
  visible,
  targetKey,
  remote,
  jumpTarget,
  onJumpHandled,
  connected,
  ghConnected,
  onClose,
  notifyPrefs,
  repositoryPath,
}: {
  branch: string | null;
  visible: boolean;
  targetKey: string;
  remote: HostRemote | undefined;
  jumpTarget: PipelineJumpTarget | null;
  onJumpHandled: (() => void) | undefined;
  connected: boolean;
  ghConnected: boolean;
  onClose: () => void;
  notifyPrefs: GitLabNotificationPreferences;
  repositoryPath: string;
}) {
  const { t } = useI18n();
  const [error, setError] = useState<GitLabError | null>(null);
  const [actionError, setActionError] = useState<GitLabError | null>(null);
  const [filter, setFilter] = useState<PipelineFilter>(branch ? "branch" : "all");
  const [search, setSearch] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [chosen, setChosen] = useState<number | null>(null);
  const [logSelection, setLogSelection] = useState<{ target: string; pipeline: number; job: PipelineJob } | null>(null);
  const [project, setProject] = useState<{ key: string; value: GitLabProject } | null>(null);
  const [loaded, setLoaded] = useState<GitLabLoaded | null>(null);
  const [tick, setTick] = useState(0);
  const [readBusy, setReadBusy] = useState(false);
  const [writeBusy, setWriteBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [newPipeline, setNewPipeline] = useState(false);
  const [cancel, setCancel] = useState<Pipeline | null>(null);
  const [play, setPlay] = useState<PipelineJob | null>(null);
  const prevFocused = useRef(true);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const focused = useWindowFocus();
  const queue = useRef(createGitLabQueue());
  const writing = useRef(false);
  const mounted = useRef(true);
  const retryAt = useRef(0);
  // Pipelines and jobs that can no longer change are fetched once; only active ones are polled.
  const finishedDetails = useRef(new Map<string, PipelineDetail>());
  const finishedLogs = useRef(new Map<string, JobLog>());
  const force = useRef(false);
  const rows = useRef<HTMLDivElement>(null);
  const lastList = useRef<{ key: string; tick: number; page: PipelinePage; updated: Date } | null>(null);
  const lastDetail = useRef<{ key: string; tick: number; value: PipelineDetail } | null>(null);
  // Only the repository tab in front, with this page open and the app focused, talks to GitLab.
  const enabled = visible && focused;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queue.current.invalidate();
    };
  }, []);
  useEffect(() => {
    if (!visible) {
      setNewPipeline(false);
      setCancel(null);
      setPlay(null);
      setBellOpen(false);
      finishedLogs.current.clear();
      setLoaded((old) => (old?.log ? { ...old, log: null } : old));
    }
  }, [visible]);
  useEffect(() => {
    if (!bellOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!bellRef.current?.contains(event.target as Node)) setBellOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [bellOpen]);
  useEffect(() => {
    if (!branch && filter === "branch") setFilter("all");
  }, [branch, filter]);
  const projectLabel = (project?.key === targetKey ? project.value.path_with_namespace : remote?.project) ?? "";
  useEffect(() => {
    if (!jumpTarget || !targetKey) return;
    setFilter("all");
    setSearch("");
    setPageNumber(1);
    setChosen(jumpTarget.pipelineId);
    setLogSelection(
      jumpTarget.job ? { target: targetKey, pipeline: jumpTarget.pipelineId, job: jumpTarget.job } : null,
    );
    force.current = true;
    setTick((value) => value + 1);
    onJumpHandled?.();
  }, [jumpTarget, targetKey, onJumpHandled]);
  const reference = filter === "branch" ? (branch ?? "") : "";
  const status = filter === "running" || filter === "failed" ? filter : "";
  const listKey = JSON.stringify([targetKey, pageNumber, reference, status]);
  const list = loaded?.list.key === listKey ? loaded.list : null;
  const searchTerm = search.trim().toLowerCase();
  const visibleItems = (list?.page.items ?? []).filter((item) => {
    if (!searchTerm) return true;
    const idStr = String(item.iid ?? item.id);
    return (
      (item.title?.toLowerCase().includes(searchTerm) ?? false) ||
      item.ref.toLowerCase().includes(searchTerm) ||
      item.sha.toLowerCase().includes(searchTerm) ||
      idStr.includes(searchTerm) ||
      `#${idStr}`.includes(searchTerm)
    );
  });
  const selected = chosen ?? list?.page.items[0]?.id ?? null;
  const detailKey = `${targetKey}|${selected}`;
  const detail = loaded?.detail?.key === detailKey ? loaded.detail.value : null;
  const logJob = logSelection?.target === targetKey && logSelection.pipeline === selected ? logSelection.job : null;
  const logKey = logJob ? `${targetKey}|${logJob.id}` : "";
  const log = logJob && loaded?.log?.key === logKey ? loaded.log : null;
  function receiveError(cause: unknown) {
    const value = gitLabError(cause);
    if (value.retryAfter) retryAt.current = Date.now() + value.retryAfter * 1000;
    setError(value);
  }
  useEffect(() => {
    if (!enabled || !connected || !targetKey || writing.current || Date.now() < retryAt.current) {
      setReadBusy(false);
      return;
    }
    let canceled = false;
    setReadBusy(true);
    const target: GitLabTarget = JSON.parse(targetKey);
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
            Date.now() - listed.updated.getTime() >= pollDelay(listed.page.items.some((p) => activeStatus(p.status)));
          // Each call starts a glab process: independent ones run together, and the list shows before the jobs arrive.
          const [projectValue, page] = await Promise.all([
            project?.key !== targetKey ? pipelinesApi.gitlabProject({ target }) : null,
            listDue ? pipelinesApi.gitlabPipelines({ target, pageNumber, reference, status }) : null,
          ]);
          if (!current()) return null;
          if (projectValue) setProject({ key: targetKey, value: projectValue });
          if (page) {
            const fresh = (listed = lastList.current = { key: listKey, tick, page, updated: new Date() });
            setLoaded((old) => ({ list: fresh, detail: old?.detail ?? null, log: old?.log ?? null }));
            syncObservedPipelineList(targetKey, page.items, projectValue?.path_with_namespace ?? projectLabel);
          }
          if (!listed) return null;
          // The newest pipeline is shown right away, with its jobs, unless one was picked.
          const id = chosen ?? listed.page.items[0]?.id ?? null;
          let detailResult: GitLabLoaded["detail"] = null;
          let detailError: unknown = null;
          if (id) {
            const key = `${targetKey}|${id}`;
            const cached = touchLru(finishedDetails.current, key);
            const summary = listed.page.items.find((p) => p.id === id);
            const recent =
              lastDetail.current?.key === key && lastDetail.current.tick === tick ? lastDetail.current.value : null;
            if (cached && !forced && (!summary || summary.status === cached.pipeline.status))
              detailResult = { key, value: cached };
            else if (recent && !forced) detailResult = { key, value: recent };
            else {
              try {
                const value = await pipelinesApi.gitlabPipelineDetail({ target, pipelineId: id });
                if (activeStatus(value.pipeline.status)) finishedDetails.current.delete(key);
                else setBoundedDetails(finishedDetails.current, key, value);
                lastDetail.current = { key, tick, value };
                detailResult = { key, value };
                syncObservedPipelineDetail(targetKey, value, projectValue?.path_with_namespace ?? projectLabel);
              } catch (cause) {
                detailError = cause;
              }
            }
          }
          let logResult: GitLabLoaded["log"] = null;
          if (logJob && logSelection?.pipeline === id && current()) {
            const key = `${targetKey}|${logJob.id}`;
            const job = [...(detailResult?.value.jobs ?? [])].find((j) => j.id === logJob.id) ?? logJob;
            const cached = touchLru(finishedLogs.current, key);
            if (cached && !forced) logResult = { key, value: cached, error: null };
            else {
              try {
                const value = await pipelinesApi.gitlabJobLog({ target, jobId: logJob.id });
                if (!activeStatus(job.status)) setBoundedLogs(finishedLogs.current, key, value);
                logResult = { key, value, error: null };
              } catch (cause) {
                logResult = { key, value: null, error: gitLabError(cause) };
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
  }, [enabled, connected, targetKey, listKey, chosen, logKey, tick]);
  const anyActive =
    !!list?.page.items.some((p) => activeStatus(p.status)) || (!!detail && activeStatus(detail.pipeline.status));
  useEffect(() => {
    const regained = focused && !prevFocused.current;
    prevFocused.current = focused;
    if (!regained || !visible) return;
    if (connected && !writing.current && !readBusy && Date.now() >= retryAt.current) {
      const age = lastList.current ? Date.now() - lastList.current.updated.getTime() : Infinity;
      if (age >= 5000) {
        force.current = true;
        setTick((value) => value + 1);
      }
    }
  }, [focused, visible, connected, readBusy]);
  useEffect(() => {
    if (!enabled || !connected || newPipeline || cancel || play || readBusy) return;
    const timer = window.setTimeout(() => {
      if (!writing.current && Date.now() >= retryAt.current) setTick((value) => value + 1);
    }, pollDelay(anyActive));
    return () => window.clearTimeout(timer);
  }, [enabled, connected, newPipeline, cancel, play, readBusy, anyActive, tick]);
  const busy = readBusy || writeBusy;
  const rateLimited = Date.now() < retryAt.current;
  function refreshNow() {
    if (!busy && Date.now() >= retryAt.current) {
      force.current = true;
      setTick((value) => value + 1);
    }
  }
  function choose(next: PipelineFilter) {
    setFilter(next);
    setPageNumber(1);
    setChosen(null);
    setLogSelection(null);
  }
  usePipelineListKeys({
    active: visible && !ghConnected,
    listActive: connected,
    blocked: connected && (newPipeline || !!cancel || !!play),
    rows,
    visibleItems,
    selected,
    writeBusy,
    onSelect: (id) => {
      setChosen(id);
      setLogSelection(null);
    },
    onEscape: () => {
      if (connected && bellOpen) setBellOpen(false);
      else if (connected && logJob) setLogSelection(null);
      else onClose();
    },
  });
  async function act(
    action: "create" | "cancel" | "retry",
    pipelineId: number | null = null,
    ref: string | null = null,
    variables: PipelineVariable[] = [],
  ) {
    if (writing.current || readBusy || !targetKey || (action === "create" && uncertain)) return;
    writing.current = true;
    setWriteBusy(true);
    setError(null);
    setActionError(null);
    try {
      const result = await pipelinesApi.gitlabPipelineAction({
        target: JSON.parse(targetKey),
        action,
        pipelineId,
        reference: ref,
        variables,
      });
      if (!mounted.current) return;
      finishedDetails.current.delete(`${targetKey}|${result.id}`);
      setNewPipeline(false);
      setCancel(null);
      if (action === "create") {
        setPageNumber(1);
        setFilter(branch && result.ref === branch ? "branch" : "all");
        setLogSelection(null);
      }
      setChosen(result.id);
      if ((action === "create" || action === "retry") && notifyPrefs.autoWatch && activeStatus(result.status)) {
        watchPipeline({
          targetKey,
          repositoryPath,
          target: JSON.parse(targetKey),
          projectLabel,
          pipelineId: result.id,
          iid: result.iid,
          ref: result.ref,
          title: result.title ?? null,
          status: result.status,
        });
      }
      showToast({
        text: t(
          action === "create"
            ? "pipelines.started"
            : action === "cancel"
              ? "pipelines.cancelRequested"
              : "pipelines.retryRequested",
        ),
      });
    } catch (cause) {
      if (!mounted.current) return;
      const failure = gitLabError(cause);
      setActionError(failure);
      if (failure.retryAfter) retryAt.current = Date.now() + failure.retryAfter * 1000;
      if (action === "create" && uncertainWrite(cause)) {
        setUncertain(true);
        setNewPipeline(false);
      }
      setCancel(null);
    } finally {
      writing.current = false;
      if (mounted.current) {
        setWriteBusy(false);
        force.current = true;
        setTick((value) => value + 1);
      }
    }
  }
  async function actOnJob(action: JobAction, job: PipelineJob) {
    if (writing.current || readBusy || !targetKey || !selected) return;
    const pipelineId = selected;
    writing.current = true;
    setWriteBusy(true);
    setError(null);
    setActionError(null);
    try {
      const result = await pipelinesApi.gitlabJobAction({ target: JSON.parse(targetKey), action, jobId: job.id });
      if (!mounted.current) return;
      finishedDetails.current.delete(`${targetKey}|${pipelineId}`);
      finishedLogs.current.delete(`${targetKey}|${job.id}`);
      // A retry is a new job: an open log follows it.
      if (logJob?.id === job.id) setLogSelection({ target: targetKey, pipeline: pipelineId, job: result });
      showToast({ text: t(`pipelines.job.${action}Requested`, { name: job.name }) });
    } catch (cause) {
      if (!mounted.current) return;
      const failure = gitLabError(cause);
      setActionError(failure);
      if (failure.retryAfter) retryAt.current = Date.now() + failure.retryAfter * 1000;
    } finally {
      writing.current = false;
      if (mounted.current) {
        setPlay(null);
        setWriteBusy(false);
        force.current = true;
        setTick((value) => value + 1);
      }
    }
  }
  return {
    error,
    setError,
    actionError,
    setActionError,
    filter,
    setFilter,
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
    newPipeline,
    setNewPipeline,
    cancel,
    setCancel,
    play,
    setPlay,
    bellOpen,
    setBellOpen,
    bellRef,
    focused,
    mounted,
    retryAt,
    finishedDetails,
    rows,
    projectLabel,
    list,
    visibleItems,
    selected,
    detail,
    logJob,
    log,
    busy,
    rateLimited,
    refreshNow,
    choose,
    act,
    actOnJob,
  };
}
