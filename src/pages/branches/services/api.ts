import { invoke } from "@/libs/tauri/tauri-core";
import type { GitLabTarget } from "@/core/gitlab/gitlab";
import type { Worktree } from "@/core/git/worktrees";
import type { LastFetch, PullInfo, StashAction } from "@/core/types/git.types";
import type {
  BranchKey,
  BranchLoss,
  BranchWorktree,
  MergeRequest,
  ProjectRemote,
  PushInfo,
  Rejection,
  RemoteInfo,
  ResetPreview,
  Stash,
  TagDetails,
  TagRemotes,
} from "../types/branches.types";

type PushArgs = {
  path: string;
  branch: string;
  remote: string;
  targetBranch: string;
  setUpstream: boolean;
  skipHooks: boolean;
};

const branchesApi = {
  run: (args: {
    path: string;
    action: string;
    kind: string;
    name: string;
    newName: string;
    confirmed?: boolean;
  }): Promise<{ branch: string | null }> => invoke("repository_branch", args),
  worktreeOf: (args: { path: string; name: string }): Promise<BranchWorktree | null> =>
    invoke("repository_branch_worktree", args),
  resetPreview: (args: { path: string; target: string }): Promise<ResetPreview> =>
    invoke("repository_reset_preview", args),
  deletionPreview: (args: { path: string; branches: BranchKey[] }): Promise<BranchLoss[]> =>
    invoke("repository_branch_deletion_preview", args),
  deleteBranches: (args: { path: string; branches: BranchKey[]; force: boolean; confirmed: boolean }): Promise<void> =>
    invoke("repository_delete_branches", args),
  setUpstream: (args: { path: string; branch: string; upstream: string | null }): Promise<void> =>
    invoke("repository_set_upstream", args),
  syncStatus: (args: { path: string }): Promise<{ ahead: number; behind: number; published: number } | null> =>
    invoke("repository_sync_status", args),
  lastFetch: (args: { path: string }): Promise<LastFetch | null> => invoke("repository_last_fetch", args),
  configurePullUpstream: (args: {
    path: string;
    branch: string;
    remote: string;
    targetBranch: string;
  }): Promise<PullInfo> => invoke("repository_configure_pull_upstream", args),
  pushInfo: (args: { path: string }): Promise<PushInfo> => invoke("repository_push_info", args),
  push: (args: PushArgs): Promise<boolean> => invoke("repository_push", args),
  pushRejection: (args: { path: string; remote: string; targetBranch: string; refresh: boolean }): Promise<Rejection> =>
    invoke("repository_push_rejection", args),
  forcePush: (args: PushArgs & { expected: string; confirmed: boolean }): Promise<boolean> =>
    invoke("repository_force_push", args),
  remotes: (args: { path: string }): Promise<RemoteInfo[]> => invoke("repository_remotes", args),
  addRemote: (args: { path: string; name: string; fetchUrl: string; pushUrl: string | null }): Promise<void> =>
    invoke("repository_add_remote", args),
  editRemote: (args: {
    path: string;
    name: string;
    newName: string;
    fetchUrl: string;
    pushUrl: string | null;
  }): Promise<void> => invoke("repository_edit_remote", args),
  removeRemote: (args: { path: string; name: string }): Promise<void> => invoke("repository_remove_remote", args),
  pushLocalRefs: (args: { path: string; remote: string; skipHooks: boolean }): Promise<void> =>
    invoke("repository_push_local_refs", args),
  stashes: (args: { path: string }): Promise<Stash[]> => invoke("repository_stashes", args),
  stashAction: (args: { path: string; id: string; action: StashAction }): Promise<{ conflicts: boolean }> =>
    invoke("repository_stash_action", args),
  tag: (args: { path: string; name: string }): Promise<TagDetails> => invoke("repository_tag", args),
  createTag: (args: { path: string; commit: string; name: string; message: string; replace: boolean }): Promise<void> =>
    invoke("repository_create_tag", args),
  tagRemotes: (args: { path: string }): Promise<TagRemotes> => invoke("repository_tag_remotes", args),
  pushTags: (args: {
    path: string;
    remote: string;
    names: string[];
    force: boolean;
    skipHooks: boolean;
  }): Promise<void> => invoke("repository_push_tags", args),
  deleteTag: (args: { path: string; name: string; remotes: string[]; confirmed: boolean }): Promise<void> =>
    invoke("repository_delete_tag", args),
  worktrees: (args: { path: string }): Promise<Worktree[]> => invoke("repository_worktrees", args),
  worktreeSuggestion: (args: { path: string; name: string }): Promise<string> =>
    invoke("repository_worktree_suggestion", args),
  addWorktree: (args: {
    path: string;
    target: string;
    mode: string;
    kind: string;
    reference: string;
    newBranch: string;
  }): Promise<string> => invoke("repository_add_worktree", args),
  removeWorktree: (args: { path: string; worktree: string; force: boolean; branch: string }): Promise<void> =>
    invoke("repository_remove_worktree", args),
  lockWorktree: (args: { path: string; worktree: string; lock: boolean; reason: string }): Promise<void> =>
    invoke("repository_lock_worktree", args),
  pruneWorktrees: (args: { path: string }): Promise<void> => invoke("repository_prune_worktrees", args),
  forkProject: (args: { target: GitLabTarget }): Promise<ProjectRemote> => invoke("gitlab_fork", args),
  mergeRequests: (args: { target: GitLabTarget }): Promise<MergeRequest[]> => invoke("gitlab_merge_requests", args),
  projectRemote: (args: { target: GitLabTarget; projectId: number }): Promise<ProjectRemote> =>
    invoke("gitlab_project_remote", args),
};

export default branchesApi;
