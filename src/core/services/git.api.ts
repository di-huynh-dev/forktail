import { invoke } from "@/libs/tauri/tauri-core";
import type { GitHubRemote } from "@/core/github/github";
import type { GitLabRemote } from "@/core/gitlab/gitlab";
import type {
  CommitDetails,
  PullConfirmation,
  PullInfo,
  PullResult,
  UndoDirection,
  UndoState,
} from "@/core/types/git.types";

const gitApi = {
  selectDirectory: (args: { defaultPath: string | null }): Promise<string | null> =>
    invoke("select_clone_directory", args),
  fetch: (args: { path: string; remote: string | null; prune?: boolean }): Promise<{ message: string }> =>
    invoke("repository_fetch", args),
  pullInfo: (args: { path: string }): Promise<PullInfo> => invoke("repository_pull_info", args),
  fastForward: (args: {
    path: string;
    branch: string;
    source: string;
    head: string;
    upstream: string;
  }): Promise<void> => invoke("repository_fast_forward", args),
  pull: (args: {
    path: string;
    branch: string;
    remote: string | null;
    targetBranch: string | null;
    mode: string;
    confirmed?: PullConfirmation["confirmation"];
  }): Promise<PullResult | PullConfirmation> => invoke("repository_pull", args),
  gitlabRemotes: (args: { path: string; instances: string[] }): Promise<GitLabRemote[]> =>
    invoke("gitlab_remotes", args),
  githubRemotes: (args: { path: string; instances: string[] }): Promise<GitHubRemote[]> =>
    invoke("github_remotes", args),
  commitDetails: (args: { path: string; commitId: string }): Promise<CommitDetails> =>
    invoke("repository_commit_details", args),
  createStash: (args: { path: string; message: string; paths: string[] | null }): Promise<void> =>
    invoke("repository_stash_create", args),
  undoState: (args: { path: string }): Promise<UndoState> => invoke("repository_undo_state", args),
  undo: (args: { path: string; direction: UndoDirection; id: number; confirmed: boolean }): Promise<UndoState> =>
    invoke("repository_undo", args),
};

export default gitApi;
