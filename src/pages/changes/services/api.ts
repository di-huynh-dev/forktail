import { invoke } from "@/libs/tauri/tauri-core";
import type { AiRequest } from "@/core/preferences/git-preferences";
import type { FileSelection, WorktreeChanges } from "@/core/git/worktree";
import type {
  CommitCheck,
  ComposedCommit,
  ComposePlan,
  ComposeResult,
  FileBlame,
  FileContent,
  FileHistory,
  HunkAction,
} from "../types/changes.types";
import type { ConflictFile } from "../utils/conflicts";
import type { FileDiff } from "@/core/diff/diff";

const changesApi = {
  changes: (args: { path: string }): Promise<WorktreeChanges> => invoke("repository_changes", args),
  stage: (args: { path: string; paths: string[] | null; action: "stage" | "unstage" }): Promise<WorktreeChanges> =>
    invoke("repository_stage", args),
  discardAll: (args: { path: string }): Promise<WorktreeChanges> => invoke("repository_discard_all", args),
  discardFiles: (args: { path: string; paths: string[] }): Promise<WorktreeChanges> =>
    invoke("repository_discard_files", args),
  ignore: (args: { path: string; patterns: string[]; untrack: boolean }): Promise<WorktreeChanges> =>
    invoke("repository_ignore", args),
  untrack: (args: { path: string; paths: string[] }): Promise<WorktreeChanges> => invoke("repository_untrack", args),
  commitCheck: (args: { path: string; amendHead: string | null; stageAll: boolean }): Promise<CommitCheck> =>
    invoke("repository_commit_check", args),
  commit: (args: {
    path: string;
    summary: string;
    description: string;
    amendHead: string | null;
    skipHooks: boolean;
    snapshot: string | null;
  }): Promise<{ id: string; summary: string }> => invoke("repository_commit", args),
  generateCommitMessage: (args: {
    path: string;
    instructions: string;
    amend: boolean;
    ai: AiRequest;
  }): Promise<{ summary: string; description: string }> => invoke("repository_generate_commit_message", args),
  cancelCommitMessage: (args: { path: string }): Promise<void> => invoke("repository_cancel_commit_message", args),
  composeCommits: (args: { path: string; instructions: string; ai: AiRequest }): Promise<ComposePlan> =>
    invoke("repository_compose_commits", args),
  cancelComposeCommits: (args: { path: string }): Promise<void> => invoke("repository_cancel_compose_commits", args),
  createComposedCommits: (args: {
    path: string;
    commits: ComposedCommit[];
    expectedHead: string | null;
    skipHooks: boolean;
  }): Promise<ComposeResult> => invoke("repository_create_composed_commits", args),
  diff: (args: {
    path: string;
    filePath: string;
    group: FileSelection["group"];
    ignoreWhitespace: boolean;
  }): Promise<FileDiff> => invoke("repository_diff", args),
  commitDiff: (args: {
    path: string;
    filePath: string;
    commitId: string;
    ignoreWhitespace: boolean;
  }): Promise<FileDiff> => invoke("repository_commit_diff", args),
  applyHunk: (args: {
    path: string;
    filePath: string;
    group: FileSelection["group"];
    index: number;
    expectedPatch: string;
    action: HunkAction;
    selectedLines?: number[];
  }): Promise<void> => invoke("repository_hunk", args),
  conflict: (args: { path: string; filePath: string }): Promise<ConflictFile> => invoke("repository_conflict", args),
  resolveConflict: (args: { path: string; expected: ConflictFile; choice: string; content: string }): Promise<void> =>
    invoke("repository_resolve_conflict", args),
  fileContent: (args: {
    path: string;
    filePath: string;
    group: FileSelection["group"];
    commitId: string | null;
  }): Promise<FileContent> => invoke("repository_file_content", args),
  file: (args: {
    path: string;
    filePath: string;
    action: "read" | "create" | "save" | "delete";
    content?: string;
    expected?: string | null;
    confirmed?: boolean;
  }): Promise<string | null> => invoke("repository_file", args),
  fileHistory: (args: { path: string; filePath: string; commitId: string | null }): Promise<FileHistory> =>
    invoke("repository_file_history", args),
  fileBlame: (args: { path: string; filePath: string; commitId: string }): Promise<FileBlame> =>
    invoke("repository_file_blame", args),
  trackedFiles: (args: { path: string; revision: string | null }): Promise<string[]> =>
    invoke("repository_tracked_files", args),
};

export default changesApi;
