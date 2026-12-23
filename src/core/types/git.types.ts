import type { StashTime } from "@/core/git/stale-stashes";
import type { ChangedFile } from "@/core/git/worktree";

export type Commit = {
  id: string;
  parents: string[];
  subject: string;
  author: string;
  authorEmail?: string;
  timestamp: number;
};
export type GitRef = {
  name: string;
  kind: string;
  target: string;
  current: boolean;
  annotated?: boolean;
  upstream?: string;
  committedAt?: number;
};
export type WorkInProgress = {
  staged: number;
  unstaged: number;
  untracked: number;
  conflicts: number;
  files: number;
  added?: number;
  removed?: number;
  parent: string | null;
};
export type SearchFilters = {
  author: string;
  message: string;
  path: string;
  code: string;
  since: string;
  until: string;
  branch: string;
};
export type History = {
  commits: Commit[];
  refs: GitRef[];
  wip: WorkInProgress | null;
  hasMore: boolean;
  githubRepository?: string | null;
};
export type CommitDetails = {
  id: string;
  parents: string[];
  subject: string;
  message: string;
  author: string;
  authorEmail: string;
  timestamp: number;
  committer: string;
  committerEmail: string;
  committerTimestamp: number;
  files: ChangedFile[];
};
export type PullInfo = {
  branch: string;
  remotes: string[];
  upstreamRemote: string | null;
  upstreamBranch: string | null;
};
export type LastFetch = { at: number; failed: boolean };
export type RepositoryStatus = {
  path: string;
  root: string | null;
  commonDir: string | null;
  bare: boolean;
  mirror: boolean;
  branch: string | null;
  head: string | null;
  upstream: string | null;
  upstreamHead: string | null;
  upstreamGone: boolean;
  ahead: number;
  behind: number;
  changes: number;
  untracked: number;
  conflicts: number;
  operation: string | null;
  lastFetch: LastFetch | null;
  shallow: boolean;
  stashes: StashTime[];
  problem: "missing" | "notRepository" | "unreadable" | null;
  error: string | null;
};
export type RepositoryView =
  { kind: "stashes" } | { kind: "upstream"; branch: string } | { kind: "compare"; base: string; compare: string };
export type RepositoryJump = { id: number; repositoryPath: string; view: RepositoryView };
export type StashAction = "apply" | "pop" | "drop";
export type WorktreeSource = { kind: "local" | "remote" | "tag" | "commit"; name: string };
export const resetModeNames = ["soft", "mixed", "hard"] as const;
export type ResetMode = (typeof resetModeNames)[number];
export type UndoChange = { kind: string; name: string; from: string | null; to: string | null };
export type UndoStep = {
  id: number;
  kind: string;
  name: string;
  detail: string | null;
  changes: UndoChange[];
  blocked: string | null;
  pushed: string[];
  note: string | null;
};
export type UndoState = { undo: UndoStep | null; redo: UndoStep | null };
export type UndoDirection = "undo" | "redo";
export type PullResult = { status: "completed" | "conflicts"; message: string };
export type PullConfirmation = { status: "confirmation"; confirmation: { local: string; upstream: string } };
