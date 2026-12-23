import type { GitLabError, GitLabTarget, GitLabUser, Pipeline } from "@/core/gitlab/gitlab";

export type DiffRefs = { base_sha: string; head_sha: string; start_sha: string };
export type MergeRequest = {
  iid: number;
  title: string;
  description: string | null;
  state: string | null;
  source_branch: string;
  target_branch: string;
  source_project_id: number;
  target_project_id: number;
  author: GitLabUser | null;
  web_url: string;
  draft: boolean;
  created_at: string | null;
  updated_at: string | null;
  sha: string | null;
  has_conflicts: boolean;
  merge_status: string | null;
  changes_count: string | null;
  diff_refs: DiffRefs | null;
};
export type InboxRequest = MergeRequest & { unresolved: number | null; pipeline: Pipeline | null };
export type InboxRepository = { path: string; name: string };
export type InboxProject = InboxRepository & {
  clones: string[];
  project: string;
  username: string;
  target: GitLabTarget;
  requests: InboxRequest[] | null;
  error: GitLabError | null;
};
export type InboxFilter = "waiting" | "mine" | "all";
export type InboxEntry = { project: InboxProject; request: InboxRequest };
export type NotePosition = {
  position_type: string | null;
  head_sha: string | null;
  old_path: string | null;
  new_path: string | null;
  old_line: number | null;
  new_line: number | null;
};
export type Note = {
  id: number;
  body: string;
  author: GitLabUser | null;
  created_at: string;
  system: boolean;
  resolvable: boolean;
  resolved: boolean;
  position: NotePosition | null;
};
export type Discussion = { id: string; notes: Note[] };
export type MergeRequestCommit = { id: string; title: string; author_name: string; created_at: string };
export type MergeRequestDetail = {
  request: MergeRequest;
  commits: MergeRequestCommit[];
  discussions: Discussion[];
  pipelines: Pipeline[] | null;
  approvals: { approved_by: { user: GitLabUser }[] } | null;
};
