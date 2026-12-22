export type CommitExplanation = { text: string; cached: boolean };
export type CommitOperationKind = "cherry-pick" | "revert" | "rebase" | "merge";
export type CommitOperationState = {
  kind: CommitOperationKind | null;
  active: boolean;
  conflicts: number;
  detail: string;
  source?: string | null;
  target?: string | null;
};
export type RebaseAction = "pick" | "squash" | "drop";
export type RewordPreview = {
  id: string;
  summary: string;
  description: string;
  head: string;
  branch: string | null;
  rewritten: number;
  pushed: string[];
};
export type SquashPreview = {
  commits: { id: string; subject: string }[];
  summary: string;
  description: string;
  head: string;
  branch: string | null;
  descendants: number;
  pushed: string[];
};
