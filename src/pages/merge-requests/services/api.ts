import type { FileDiff } from "@/core/diff/diff";
import type { ChangedFile } from "@/core/git/worktree";
import type { GitLabTarget } from "@/core/gitlab/gitlab";
import { invoke } from "@/libs/tauri/tauri-core";
import type { InboxRequest, MergeRequestDetail } from "../types/merge-requests.types";

const mergeRequestsApi = {
  inbox: (args: { target: GitLabTarget }): Promise<InboxRequest[]> => invoke("gitlab_merge_request_inbox", args),
  detail: (args: { target: GitLabTarget; iid: number }): Promise<MergeRequestDetail> =>
    invoke("gitlab_merge_request_detail", args),
  files: (args: { path: string; remote: string; iid: number; base: string; head: string }): Promise<ChangedFile[]> =>
    invoke("repository_merge_request_files", args),
  diff: (args: {
    path: string;
    base: string;
    head: string;
    filePath: string;
    ignoreWhitespace: boolean;
  }): Promise<FileDiff> => invoke("repository_merge_request_diff", args),
};

export default mergeRequestsApi;
