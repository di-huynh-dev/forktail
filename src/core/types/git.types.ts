import type { ChangedFile } from "@/core/git/worktree";

export type Commit = { id: string; parents: string[]; subject: string; author: string; authorEmail?: string; timestamp: number };
export type GitRef = { name: string; kind: string; target: string; current: boolean; annotated?: boolean; upstream?: string };
export type WorkInProgress = { staged: number; unstaged: number; untracked: number; conflicts: number; files: number; added?: number; removed?: number; parent: string | null };
export type SearchFilters = { author: string; message: string; path: string; code: string; since: string; until: string; branch: string };
export type History = { commits: Commit[]; refs: GitRef[]; wip: WorkInProgress | null; hasMore: boolean; githubRepository?: string | null };
export type CommitDetails = {
  id: string; parents: string[]; subject: string; message: string;
  author: string; authorEmail: string; timestamp: number;
  committer: string; committerEmail: string; committerTimestamp: number;
  files: ChangedFile[];
};
export type PullInfo = { branch: string; remotes: string[]; upstreamRemote: string | null; upstreamBranch: string | null };
export type StashAction = "apply" | "pop" | "drop";
export type WorktreeSource = { kind: "local" | "remote" | "tag" | "commit"; name: string };
export const resetModeNames = ["soft", "mixed", "hard"] as const;
export type ResetMode = typeof resetModeNames[number];
