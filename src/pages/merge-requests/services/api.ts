import type { FileDiff } from "@/core/diff/diff";
import type { ChangedFile } from "@/core/git/worktree";
import type { HostProvider, HostTarget } from "@/core/hosting/hosting";
import { invoke } from "@/libs/tauri/tauri-core";
import type { CreateOutcome, LocalBranch, NewRequest, Preview, ServerBranch } from "../types/compose.types";
import type {
  InboxRequest,
  MergeMethod,
  MergeRequest,
  MergeRequestDetail,
  NewPosition,
  PushedBranch,
} from "../types/merge-requests.types";
import type { MachineReport } from "../types/review.types";

type OnServer = { target: HostTarget };
type MergeRequestRef = OnServer & { iid: number };
type LocalRequest = {
  path: string;
  remote: string;
  provider: HostProvider;
  iid: number;
  base: string;
  head: string;
};

const commands = {
  gitlab: {
    inbox: "gitlab_merge_request_inbox",
    detail: "gitlab_merge_request_detail",
    comment: "gitlab_merge_request_comment",
    reply: "gitlab_merge_request_reply",
    resolve: "gitlab_merge_request_resolve",
    approve: "gitlab_merge_request_approve",
    merge: "gitlab_merge_request_merge",
    branches: "gitlab_branches",
    openRequestsOf: "gitlab_open_requests_of_branch",
    pushedBranch: "gitlab_pushed_branch",
    prepare: "gitlab_merge_request_prepare",
    create: "gitlab_merge_request_create",
  },
  github: {
    inbox: "github_pull_request_inbox",
    detail: "github_pull_request_detail",
    comment: "github_pull_request_comment",
    reply: "github_pull_request_reply",
    resolve: "github_pull_request_resolve",
    approve: "github_pull_request_approve",
    merge: "github_pull_request_merge",
    branches: "github_branches",
    openRequestsOf: "github_open_requests_of_branch",
    pushedBranch: "github_pushed_branch",
    prepare: "github_pull_request_prepare",
    create: "github_pull_request_create",
  },
};

const onServer =
  <Args extends OnServer, Result>(action: keyof typeof commands.gitlab) =>
  (args: Args): Promise<Result> =>
    invoke(commands[args.target.provider][action], args);

const mergeRequestsApi = {
  inbox: onServer<OnServer, InboxRequest[]>("inbox"),
  detail: onServer<MergeRequestRef, MergeRequestDetail>("detail"),
  comment: onServer<MergeRequestRef & { body: string; position: NewPosition | null }, unknown>("comment"),
  reply: onServer<MergeRequestRef & { discussion: string; body: string }, unknown>("reply"),
  resolve: onServer<MergeRequestRef & { discussion: string; resolved: boolean }, unknown>("resolve"),
  approve: onServer<MergeRequestRef & { sha: string | null }, void>("approve"),
  merge: onServer<
    MergeRequestRef & { sha: string; removeSource: boolean; method: MergeMethod | null },
    { sourceKept?: boolean }
  >("merge"),
  branches: onServer<OnServer, ServerBranch[]>("branches"),
  openRequestsOf: onServer<OnServer & { sourceBranch: string; targetBranch: string | null }, MergeRequest[]>(
    "openRequestsOf",
  ),
  pushedBranch: onServer<OnServer & { sourceBranch: string }, PushedBranch>("pushedBranch"),
  prepare: onServer<OnServer & { sourceBranch: string; targetBranch: string }, Preview>("prepare"),
  create: onServer<OnServer & { request: NewRequest }, CreateOutcome>("create"),
  files: (args: LocalRequest): Promise<ChangedFile[]> => invoke("repository_merge_request_files", args),
  checks: (args: LocalRequest & { targetBranch: string }): Promise<MachineReport> =>
    invoke("repository_merge_request_checks", args),
  diff: (args: {
    path: string;
    base: string;
    head: string;
    filePath: string;
    ignoreWhitespace: boolean;
  }): Promise<FileDiff> => invoke("repository_merge_request_diff", args),
  localBranch: (args: {
    path: string;
    remote: string;
    branch: string | null;
    remoteSha: string | null;
  }): Promise<LocalBranch | null> => invoke("repository_local_branch", args),
};

export default mergeRequestsApi;
