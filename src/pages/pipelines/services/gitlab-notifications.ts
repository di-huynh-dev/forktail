import { useSyncExternalStore } from "react";
import pipelinesApi from "./api";
import {
  activeStatus,
  gitLabError,
  gitlabNotificationPreferences,
  pollDelay,
  shouldNotifyPipelineStatus,
  type GitLabTarget,
  type Pipeline,
  type PipelineDetail,
} from "@/core/gitlab/gitlab";
import { getGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import type { WatchedPipeline, PipelineWatchInput, PipelineWatchSnapshot } from "../types/pipeline-watch.types";
import { pipelineWatchKey, summarizePipelineAlert } from "../utils/pipeline-alerts";
import { deliverNotification, requestNotificationPermission } from "./pipeline-alert-delivery";

const MAX_CONSECUTIVE_POLL_FAILURES = 5;
const RECENT_OBSERVATION_MS = 12000;

let snapshot: PipelineWatchSnapshot = { watched: [], unreadByRepo: {} };
const listeners = new Set<() => void>();
const visibleRepos = new Set<string>();
let pollTimer: number | null = null;
let polling = false;

function emit() {
  listeners.forEach((listener) => listener());
}

function updateSnapshot(next: PipelineWatchSnapshot) {
  snapshot = next;
  emit();
  schedulePoll();
}

export function setPipelinesViewVisible(repositoryPath: string, visible: boolean) {
  if (visible) {
    visibleRepos.add(repositoryPath);
    if (snapshot.unreadByRepo[repositoryPath]?.length) {
      clearUnreadPipelineAlerts(repositoryPath);
    }
  } else {
    visibleRepos.delete(repositoryPath);
  }
}

export function clearUnreadPipelineAlerts(repositoryPath: string) {
  if (!snapshot.unreadByRepo[repositoryPath]?.length) return;
  const unreadByRepo = { ...snapshot.unreadByRepo };
  delete unreadByRepo[repositoryPath];
  updateSnapshot({ ...snapshot, unreadByRepo });
}

export function isPipelineWatched(targetKey: string, pipelineId: number) {
  const key = pipelineWatchKey(targetKey, pipelineId);
  return snapshot.watched.some((entry) => entry.key === key);
}

// A manual dismissal or a fast completion can race an in-flight discovery request.
const recentlyStopped = new Set<string>();
function rememberStopped(key: string) {
  recentlyStopped.add(key);
  window.setTimeout(() => recentlyStopped.delete(key), 120000);
}

export function watchDiscovered(target: GitLabTarget, projectLabel: string, items: Pipeline[]) {
  const targetKey = JSON.stringify(target);
  const finished: Pipeline[] = [];
  const { mode } = gitlabNotificationPreferences(getGitLabPreferences());
  for (const item of items) {
    // Pipeline IDs are unique across projects on the same GitLab instance.
    const key = pipelineWatchKey(target.instance, item.id);
    if (
      recentlyStopped.has(key) ||
      snapshot.watched.some((entry) => entry.target.instance === target.instance && entry.pipelineId === item.id)
    )
      continue;
    if (!activeStatus(item.status) && !shouldNotifyPipelineStatus(item.status, mode)) continue;
    registerWatch({
      targetKey,
      target,
      repositoryPath: target.path,
      projectLabel,
      pipelineId: item.id,
      iid: item.iid,
      ref: item.ref,
      title: item.title ?? null,
      status: item.status,
    });
    if (!activeStatus(item.status)) finished.push(item);
  }
  if (finished.length) syncObservedPipelineList(targetKey, finished, projectLabel);
}

export function watchPipeline(input: PipelineWatchInput): boolean {
  return activeStatus(input.status) && registerWatch(input);
}

function registerWatch(input: PipelineWatchInput): boolean {
  const key = pipelineWatchKey(input.targetKey, input.pipelineId);
  const now = Date.now();
  const existing = snapshot.watched.find((entry) => entry.key === key);
  if (existing) {
    updateSnapshot({
      ...snapshot,
      watched: snapshot.watched.map((entry) =>
        entry.key === key
          ? {
              ...entry,
              projectLabel: input.projectLabel || entry.projectLabel,
              iid: input.iid ?? entry.iid,
              ref: input.ref || entry.ref,
              title: input.title ?? entry.title,
              status: input.status,
              lastCheckedAt: now,
            }
          : entry,
      ),
    });
    return true;
  }
  if (gitlabNotificationPreferences(getGitLabPreferences()).os) requestNotificationPermission();
  const entry: WatchedPipeline = {
    ...input,
    key,
    addedAt: now,
    lastCheckedAt: now,
    retryAt: 0,
    failures: 0,
  };
  updateSnapshot({ ...snapshot, watched: [entry, ...snapshot.watched] });
  return true;
}

export function unwatchPipeline(targetKey: string, pipelineId: number) {
  const key = pipelineWatchKey(targetKey, pipelineId);
  if (!snapshot.watched.some((entry) => entry.key === key)) return;
  rememberStopped(pipelineWatchKey(JSON.parse(targetKey).instance, pipelineId));
  updateSnapshot({
    ...snapshot,
    watched: snapshot.watched.filter((entry) => entry.key !== key),
  });
}

export function toggleWatchPipeline(input: PipelineWatchInput): boolean {
  if (isPipelineWatched(input.targetKey, input.pipelineId)) {
    unwatchPipeline(input.targetKey, input.pipelineId);
    return false;
  }
  return watchPipeline(input);
}

function finalizeWatch(entry: WatchedPipeline, status: string, detail: PipelineDetail | null) {
  // Remove from watched immediately so concurrent list/detail refreshes can never double-fire.
  if (!snapshot.watched.some((item) => item.key === entry.key)) return;
  rememberStopped(pipelineWatchKey(entry.target.instance, entry.pipelineId));
  const remaining = snapshot.watched.filter((item) => item.key !== entry.key);
  const prefs = gitlabNotificationPreferences(getGitLabPreferences());
  const outcome = shouldNotifyPipelineStatus(status, prefs.mode);
  if (!outcome) {
    updateSnapshot({ ...snapshot, watched: remaining });
    return;
  }
  const alert = summarizePipelineAlert(entry, detail, outcome);
  const shouldMarkUnread =
    !visibleRepos.has(entry.repositoryPath) ||
    (typeof document !== "undefined" && (document.visibilityState === "hidden" || !document.hasFocus()));
  const unreadByRepo = shouldMarkUnread
    ? {
        ...snapshot.unreadByRepo,
        [entry.repositoryPath]: [alert, ...(snapshot.unreadByRepo[entry.repositoryPath] ?? [])].slice(0, 10),
      }
    : snapshot.unreadByRepo;
  updateSnapshot({ watched: remaining, unreadByRepo });
  deliverNotification(alert);
}

/** Called when GitLabPipelines already loaded a fresh pipeline list so the watcher stays in sync without extra API calls. */
export function syncObservedPipelineList(targetKey: string, items: Pipeline[], projectLabel?: string) {
  if (!snapshot.watched.length) return;
  const now = Date.now();
  let changed = false;
  const toResolve: { entry: WatchedPipeline; item: Pipeline }[] = [];
  const nextWatched = snapshot.watched.map((entry) => {
    if (entry.targetKey !== targetKey) return entry;
    const item = items.find((pipeline) => pipeline.id === entry.pipelineId);
    if (!item) return entry;
    if (!activeStatus(item.status)) {
      toResolve.push({ entry, item });
      return entry;
    }
    changed = true;
    return {
      ...entry,
      projectLabel: projectLabel || entry.projectLabel,
      iid: item.iid ?? entry.iid,
      ref: item.ref || entry.ref,
      title: item.title ?? entry.title,
      status: item.status,
      lastCheckedAt: now,
      failures: 0,
    };
  });
  if (changed) {
    updateSnapshot({ ...snapshot, watched: nextWatched });
  }
  for (const { entry, item } of toResolve) {
    const mergedEntry: WatchedPipeline = {
      ...entry,
      projectLabel: projectLabel || entry.projectLabel,
      iid: item.iid ?? entry.iid,
      ref: item.ref || entry.ref,
      title: item.title ?? entry.title,
      status: item.status,
    };
    const prefs = gitlabNotificationPreferences(getGitLabPreferences());
    const outcome = shouldNotifyPipelineStatus(item.status, prefs.mode);
    if (outcome) {
      // Fetch detail once so the notification includes job counts / failed job name.
      void pipelinesApi
        .gitlabPipelineDetail({
          target: entry.target,
          pipelineId: entry.pipelineId,
        })
        .then((detail) => finalizeWatch(mergedEntry, detail.pipeline.status, detail))
        .catch(() => finalizeWatch(mergedEntry, item.status, null));
    } else {
      finalizeWatch(mergedEntry, item.status, null);
    }
  }
}

/** Called when GitLabPipelines loaded a fresh pipeline detail. */
export function syncObservedPipelineDetail(targetKey: string, detail: PipelineDetail, projectLabel?: string) {
  const key = pipelineWatchKey(targetKey, detail.pipeline.id);
  const entry = snapshot.watched.find((item) => item.key === key);
  if (!entry) return;
  const updated: WatchedPipeline = {
    ...entry,
    projectLabel: projectLabel || entry.projectLabel,
    iid: detail.pipeline.iid ?? entry.iid,
    ref: detail.pipeline.ref || entry.ref,
    title: detail.pipeline.title ?? entry.title,
    status: detail.pipeline.status,
    lastCheckedAt: Date.now(),
    failures: 0,
  };
  if (!activeStatus(detail.pipeline.status)) {
    finalizeWatch(updated, detail.pipeline.status, detail);
    return;
  }
  updateSnapshot({
    ...snapshot,
    watched: snapshot.watched.map((item) => (item.key === key ? updated : item)),
  });
}

function schedulePoll() {
  if (typeof window === "undefined") return;
  if (pollTimer !== null) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (!snapshot.watched.length || polling) return;
  const now = Date.now();
  const nextDue = Math.min(
    ...snapshot.watched.map((entry) => Math.max(entry.retryAt, entry.lastCheckedAt + pollDelay(true))),
  );
  const delay = Math.max(1000, nextDue - now);
  pollTimer = window.setTimeout(() => {
    pollTimer = null;
    void pollWatchedPipelines();
  }, delay);
}

async function pollWatchedPipelines() {
  if (polling || !snapshot.watched.length) return;
  polling = true;
  try {
    const queue = [...snapshot.watched];
    for (const candidate of queue) {
      const current = snapshot.watched.find((item) => item.key === candidate.key);
      if (!current) continue;
      const now = Date.now();
      if (now < current.retryAt || now - current.lastCheckedAt < RECENT_OBSERVATION_MS) continue;
      try {
        const detail = await pipelinesApi.gitlabPipelineDetail({
          target: current.target,
          pipelineId: current.pipelineId,
        });
        const fresh = snapshot.watched.find((item) => item.key === current.key);
        if (!fresh) continue;
        const nextEntry: WatchedPipeline = {
          ...fresh,
          iid: detail.pipeline.iid ?? fresh.iid,
          ref: detail.pipeline.ref || fresh.ref,
          title: detail.pipeline.title ?? fresh.title,
          status: detail.pipeline.status,
          lastCheckedAt: Date.now(),
          retryAt: 0,
          failures: 0,
        };
        if (!activeStatus(detail.pipeline.status)) {
          finalizeWatch(nextEntry, detail.pipeline.status, detail);
        } else {
          updateSnapshot({
            ...snapshot,
            watched: snapshot.watched.map((item) => (item.key === current.key ? nextEntry : item)),
          });
        }
      } catch (cause) {
        const error = gitLabError(cause);
        const fresh = snapshot.watched.find((item) => item.key === current.key);
        if (!fresh) continue;
        const failures = fresh.failures + 1;
        const terminalError = ["unauthorized", "forbidden", "not_found", "glab_missing"].includes(error.code);
        if (terminalError || failures >= MAX_CONSECUTIVE_POLL_FAILURES) {
          unwatchPipeline(fresh.targetKey, fresh.pipelineId);
        } else {
          const retryAt = error.retryAfter ? Date.now() + error.retryAfter * 1000 : Date.now() + pollDelay(true);
          updateSnapshot({
            ...snapshot,
            watched: snapshot.watched.map((item) =>
              item.key === current.key ? { ...item, lastCheckedAt: Date.now(), retryAt, failures } : item,
            ),
          });
        }
      }
    }
  } finally {
    polling = false;
    schedulePoll();
  }
}

export function usePipelineWatches() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => snapshot,
    () => snapshot,
  );
}
