import { gitLabTargetOf, type GitLabPreferences, type GitLabRemote, type GitLabTarget } from "@/core/gitlab/gitlab";
import { projectUrl } from "@/core/links/web-url";
import type { MergeRequest, PushedBranch } from "../types/merge-requests.types";

export type GitLabPlace = { kind: "gitlab"; target: GitLabTarget; project: string; url: string | null; main: boolean };
export type PushPlace = GitLabPlace | { kind: "github"; url: string } | { kind: "connect" };
export type PushNext =
  | { kind: "none" }
  | { kind: "create" }
  | { kind: "view"; request: MergeRequest }
  | { kind: "choose"; requests: MergeRequest[] }
  | { kind: "web"; url: string; unchecked: boolean };

const encodedPath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export function pushPlace(
  path: string,
  remotes: GitLabRemote[],
  preferences: GitLabPreferences,
  remoteName: string,
  branch: string,
): PushPlace | null {
  const { remote, target } = gitLabTargetOf(path, remotes, preferences, remoteName);
  if (!remote) return null;
  if (target)
    return {
      kind: "gitlab",
      target,
      project: remote.project,
      url: projectUrl(remote, target.instance),
      main: gitLabTargetOf(path, remotes, preferences).remote?.name === remote.name,
    };
  if (remote.host === "github.com")
    return { kind: "github", url: `https://github.com/${encodedPath(remote.project)}/pull/new/${encodedPath(branch)}` };
  return remote.host.includes("gitlab") ? { kind: "connect" } : null;
}

const pageUrl = (project: string, page: string, query: Record<string, string>) =>
  `${project.replace(/\/+$/, "")}/-/merge_requests${page}?${new URLSearchParams(query)}`;

export function nextAfterPush(
  project: string | null,
  found: PushedBranch | null,
  branch: string,
  environment: boolean,
): PushNext {
  if (found?.requests.length === 1) return { kind: "view", request: found.requests[0] };
  if (found?.requests.length) return { kind: "choose", requests: found.requests };
  if (environment || found?.default) return { kind: "none" };
  if (!found)
    return project
      ? { kind: "web", unchecked: true, url: pageUrl(project, "", { state: "opened", source_branch: branch }) }
      : { kind: "none" };
  return found.fork
    ? {
        kind: "web",
        unchecked: false,
        url: pageUrl(found.projectUrl, "/new", { "merge_request[source_branch]": branch }),
      }
    : { kind: "create" };
}
