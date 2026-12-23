export type ResetPreview = { from: string | null; to: string; leaving: number; arriving: number };
export type BranchKey = `${"local" | "remote"}:${string}`;
export type BranchLoss = {
  name: string;
  merged: boolean;
  onlyHere: number;
  commits: { shortSha: string; subject: string }[];
};
export type BranchWorktree = { path: string; head: string; prunable: boolean; locked: boolean };
export type CheckoutRequest = { action: "checkout" | "create"; kind: string; name: string; newName: string };
export type PushInfo = {
  branch: string;
  remotes: string[];
  defaultRemote: string | null;
  upstreamRemote: string | null;
  upstreamBranch: string | null;
};
export type RemoteCommit = { sha: string; shortSha: string; subject: string; author: string };
export type Rejection = { expected: string | null; incoming: number; commits: RemoteCommit[]; outgoing: number };
export type RemoteInfo = { name: string; fetchUrl: string; pushUrl: string | null };
export type Stash = { id: string; selector: string; message: string; createdAt?: number };
export type TagDetails = {
  name: string;
  target: string;
  annotated: boolean;
  message: string;
  tagger: string | null;
  date: number | null;
};
export type TagRemotes = { remotes: string[]; defaultRemote: string | null };
export type ProjectRemote = {
  id: number;
  path_with_namespace: string;
  http_url_to_repo: string;
  ssh_url_to_repo: string;
  web_url: string;
  namespace: { path: string };
};
export type MergeRequest = {
  iid: number;
  title: string;
  source_branch: string;
  target_branch: string;
  source_project_id: number;
  target_project_id: number;
  author: { name: string; username: string } | null;
  web_url: string;
  draft: boolean;
};
