import type { Pipeline } from "@/core/gitlab/gitlab";
import type { HostError, HostTarget } from "@/core/hosting/hosting";
import type { MergeRequest, MergeRequestCommit } from "./merge-requests.types";

export type ServerBranch = { name: string; sha: string; default: boolean; protected: boolean };
export type PreviewFile = {
  path: string;
  originalPath: string | null;
  status: string;
  added: number | null;
  removed: number | null;
  binary: boolean;
  limited: boolean;
  patch: string | null;
};
export type Comparison = {
  base: string;
  commits: MergeRequestCommit[];
  targetOnly: MergeRequestCommit[];
  files: PreviewFile[];
  partial: boolean;
  identical: boolean;
};
export type Preview = {
  project: { id: number; name: string; path_with_namespace: string; web_url: string };
  source: ServerBranch;
  target: ServerBranch;
  existing: MergeRequest[];
  comparison: Comparison | null;
  comparisonError: HostError | null;
  pipeline: Pipeline | null;
};
export type LocalBranch = {
  name: string;
  remoteBranch: string;
  ahead: number | null;
  behind: number | null;
};
export type NewRequest = {
  sourceBranch: string;
  targetBranch: string;
  sourceSha: string;
  targetSha: string;
  title: string;
  description: string;
  draft: boolean;
};
export type CreateOutcome =
  | { state: "created"; request: MergeRequest }
  | { state: "existing"; requests: MergeRequest[] }
  | { state: "stale" }
  | { state: "unknown" };
export type ComposeStart = {
  path: string | null;
  remote?: string;
  source?: string;
  target?: string;
  local?: boolean;
  promotion?: boolean;
  push?: () => void;
};
export type ComposeOpen = {
  target: HostTarget;
  project: string;
  request: Pick<MergeRequest, "iid" | "web_url">;
  sha: string | null;
  main?: boolean;
};
