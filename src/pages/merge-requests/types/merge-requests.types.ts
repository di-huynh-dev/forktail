import type { Pipeline } from "@/core/gitlab/gitlab";
import type { HostError, HostTarget, HostUser } from "@/core/hosting/hosting";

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
  author: HostUser | null;
  web_url: string;
  draft: boolean;
  created_at: string | null;
  updated_at: string | null;
  sha: string | null;
  has_conflicts: boolean;
  merge_status: string | null;
  changes_count: string | null;
  diff_refs: DiffRefs | null;
  detailed_merge_status?: string | null;
  squash?: boolean;
  force_remove_source_branch?: boolean | null;
  user?: { can_merge: boolean } | null;
};
export type PushedBranch = { projectUrl: string; default: boolean; fork: boolean; requests: MergeRequest[] };
export type InboxRequest = MergeRequest & { unresolved: number | null; pipeline: Pipeline | null };
export type InboxRepository = { path: string; name: string };
export type InboxProject = InboxRepository & {
  clones: string[];
  project: string;
  url: string | null;
  username: string;
  target: HostTarget;
  requests: InboxRequest[] | null;
  error: HostError | null;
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
  author: HostUser | null;
  created_at: string;
  system: boolean;
  resolvable: boolean;
  resolved: boolean;
  position: NotePosition | null;
};
export type Discussion = { id: string; notes: Note[]; replyable?: boolean };
export type MergeRequestCommit = { id: string; title: string; author_name: string; created_at: string };
export type MergeMethod = "merge" | "squash" | "rebase";
export type MergeRequestDetail = {
  request: MergeRequest;
  commits: MergeRequestCommit[];
  discussions: Discussion[];
  pipelines: Pipeline[] | null;
  approvals: Approvals | null;
  merge?: { methods: MergeMethod[]; preferred: MergeMethod };
};
export type Approvals = {
  approved_by: { user: HostUser }[];
  changes_requested_by?: { user: HostUser }[];
  user_can_approve?: boolean | null;
  user_has_approved?: boolean | null;
};
export type NewPosition = DiffRefs & {
  old_path: string;
  new_path: string;
  old_line: number | null;
  new_line: number | null;
};
export type LineFocus = { path: string; key: string | null };
export type DiscussionActions = {
  onReply: (discussion: string, body: string) => Promise<string | null>;
  onResolve: (discussion: string, resolved: boolean) => Promise<string | null>;
};
export type SelectedRequest = { path: string; iid: number; sha?: string; url?: string; view?: "review" };
