import { invoke } from "@/libs/tauri/tauri-core";
import type { AiRequest } from "@/core/preferences/git-preferences";
import type { WorktreeChanges } from "@/core/git/worktree";
import type { Commit, History, SearchFilters } from "@/core/types/git.types";
import type {
  CommitExplanation,
  CommitOperationKind,
  CommitOperationState,
  RebaseAction,
  RewordPreview,
  SquashPreview,
} from "../types/history.types";

type RewriteResult = { id: string; head: string };
type RebasePreview = {
  branch: string;
  head: string;
  onto: string;
  commits: { id: string; subject: string; published: boolean }[];
  publishedOn: string | null;
  dirty: boolean;
};

const historyApi = {
  history: (args: {
    path: string;
    limit: number;
    showTags: boolean;
    showStashes: boolean;
    hiddenBranches: string[];
    reveal: string | null;
  }): Promise<History> => invoke("repository_history", args),
  searchCommits: (args: { path: string; query: string; filters: SearchFilters | null }): Promise<Commit[]> =>
    invoke("repository_search_commits", args),
  commitOperation: (args: {
    path: string;
    action: string;
    kind: CommitOperationKind;
    mainline: number | null;
    ids: string[];
    expectedHead: string;
    expectedBranch: string;
    onto: string | null;
    interactive: boolean;
    actions?: RebaseAction[] | null;
  }): Promise<CommitOperationState> => invoke("repository_commit_operation", args),
  rebasePreview: (args: { path: string; onto: string }): Promise<RebasePreview> =>
    invoke("repository_rebase_preview", args),
  rewordPreview: (args: { path: string; commitId: string }): Promise<RewordPreview> =>
    invoke("repository_reword_preview", args),
  reword: (args: {
    path: string;
    commitId: string;
    summary: string;
    description: string;
    expectedHead: string;
    confirmed: boolean;
  }): Promise<RewriteResult> => invoke("repository_reword", args),
  squashPreview: (args: { path: string; commitIds: string[] }): Promise<SquashPreview> =>
    invoke("repository_squash_preview", args),
  squash: (args: {
    path: string;
    commitIds: string[];
    summary: string;
    description: string;
    expectedHead: string;
    confirmed: boolean;
  }): Promise<RewriteResult> => invoke("repository_squash", args),
  explainCommits: (args: {
    path: string;
    commitIds: string[];
    instructions: string;
    ai: AiRequest;
    refresh: boolean;
  }): Promise<CommitExplanation> => invoke("repository_explain_commits", args),
  cancelExplanation: (args: { path: string }): Promise<void> => invoke("repository_cancel_commit_explanation", args),
  restoreFiles: (args: {
    path: string;
    commitId: string;
    paths: string[];
    overwrite: boolean;
  }): Promise<WorktreeChanges> => invoke("repository_restore_files", args),
  removeStashFile: (args: { path: string; id: string; file: string }): Promise<string> =>
    invoke("repository_stash_remove_file", args),
};

export default historyApi;
