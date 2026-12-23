import type { FileDiff } from "@/core/diff/diff";
import type { ChangedFile } from "@/core/git/worktree";
import type { GitLabTarget } from "@/core/gitlab/gitlab";
import { invoke } from "@/libs/tauri/tauri-core";
import type {
  Discussion,
  InboxRequest,
  MergeRequest,
  MergeRequestDetail,
  NewPosition,
  Note,
} from "../types/merge-requests.types";

type MergeRequestRef = { target: GitLabTarget; iid: number };

const mergeRequestsApi = {
  inbox: (args: { target: GitLabTarget }): Promise<InboxRequest[]> => invoke("gitlab_merge_request_inbox", args),
  detail: (args: MergeRequestRef): Promise<MergeRequestDetail> => invoke("gitlab_merge_request_detail", args),
  comment: (args: MergeRequestRef & { body: string; position: NewPosition | null }): Promise<Discussion> =>
    invoke("gitlab_merge_request_comment", args),
  reply: (args: MergeRequestRef & { discussion: string; body: string }): Promise<Note> =>
    invoke("gitlab_merge_request_reply", args),
  resolve: (args: MergeRequestRef & { discussion: string; resolved: boolean }): Promise<Discussion> =>
    invoke("gitlab_merge_request_resolve", args),
  approve: (args: MergeRequestRef & { sha: string | null }): Promise<void> =>
    invoke("gitlab_merge_request_approve", args),
  merge: (args: MergeRequestRef & { sha: string; removeSource: boolean }): Promise<MergeRequest> =>
    invoke("gitlab_merge_request_merge", args),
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
