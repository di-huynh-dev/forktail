import type { ReactNode } from "react";
import type { RepositoryStatus } from "@/core/types/git.types";

export type DashboardRepository = { path: string; name: string };
export type DashboardSection = { id: string | null; name: string | null; repositories: DashboardRepository[] };

export type AttentionReason =
  "unreadable" | "conflict" | "operation" | "diverged" | "uncommitted" | "behind" | "pipeline" | "review";
export type DashboardFilter = "all" | "attention" | "uncommitted" | "behind" | "pipelines" | "review";
export type DashboardSources = { pipelines: boolean; review: boolean };
export type AttentionRow = {
  status: RepositoryStatus | null;
  failed: number | null;
  reviews: number | null;
  unknown?: (keyof DashboardSources)[];
};
export type FilterCount = { count: number; complete: boolean; unknown: number };

export type DashboardRow = DashboardRepository &
  AttentionRow & {
    hint: string | null;
    fetching: boolean;
    fetchError: string | null;
    pipeline: ReactNode;
    review: ReactNode;
    details: ReactNode;
  };
export type DashboardEditor = { id: string; name: string; command: string; found: boolean };
export type RowActions = {
  onOpen: (path: string) => void;
  onEditor: (path: string, editor: DashboardEditor) => void;
  onTerminal: (path: string) => void;
  onFetch: (paths: string[]) => void;
  onCopyPath: (path: string) => void;
  onLocate: (path: string) => void;
  onRemove: (path: string) => void;
  onRetry: (path: string) => void;
};
export type DashboardGroup = { id: string | null; name: string | null; rows: DashboardRow[] };
export type DashboardView = { filter: DashboardFilter; search: string; group: string | null };

export type PullSkipReason =
  | "missing"
  | "notRepository"
  | "unreadable"
  | "busy"
  | "fetchFailed"
  | "bare"
  | "empty"
  | "detached"
  | "operation"
  | "conflicts"
  | "noUpstream"
  | "upstreamDeleted"
  | "diverged"
  | "changes";
export type PullCandidate = {
  path: string;
  name: string;
  busy: boolean;
  fetchError: string | null;
  status: RepositoryStatus | null;
};
export type PullItem = {
  path: string;
  name: string;
  branch: string;
  source: string;
  head: string;
  upstream: string;
  shared: string;
  commits: number;
  untracked: number;
};
export type PullSkip = { path: string; name: string; reason: PullSkipReason; detail: string | null };
export type PullPlan = { ready: PullItem[]; skipped: PullSkip[]; current: number };
export type PullResult = PullItem & { error: string | null };
export type PullState =
  | { step: "checking"; done: number; total: number }
  | { step: "review"; plan: PullPlan }
  | { step: "pulling"; plan: PullPlan; done: number; total: number }
  | { step: "done"; plan: PullPlan; results: PullResult[] };
