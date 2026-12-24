import type { HostTarget } from "@/core/hosting/hosting";
import { hostTargetOf, type FoundRemotes, type HostPreferences, type RemotePick } from "@/core/hosting/remotes";
import { encodedPath, projectUrl } from "@/core/links/web-url";
import type { MergeRequest, PushedBranch } from "../types/merge-requests.types";

export type ServerPlace = { kind: "server"; target: HostTarget; project: string; url: string | null; main: boolean };
export type PushPlace = ServerPlace | { kind: "github"; url: string } | { kind: "connect" };
export type PushNext =
  | { kind: "none" }
  | { kind: "create" }
  | { kind: "view"; request: MergeRequest }
  | { kind: "choose"; requests: MergeRequest[] }
  | { kind: "web"; url: string; unchecked: boolean };

const trimmed = (url: string) => url.replace(/\/+$/, "");
const pages = {
  gitlab: {
    open: (project: string, branch: string) =>
      `${trimmed(project)}/-/merge_requests?${new URLSearchParams({ state: "opened", source_branch: branch })}`,
    create: (project: string, branch: string) =>
      `${trimmed(project)}/-/merge_requests/new?${new URLSearchParams({ "merge_request[source_branch]": branch })}`,
  },
  github: {
    open: (project: string, branch: string) =>
      `${trimmed(project)}/pulls?${new URLSearchParams({ q: `is:pr is:open head:${branch}` })}`,
    create: (project: string, branch: string) => `${trimmed(project)}/pull/new/${encodedPath(branch)}`,
  },
};

export function pushPlace(
  path: string,
  remotes: FoundRemotes,
  preferences: HostPreferences,
  push: { remote: string; branch: string },
  picked: RemotePick | null,
): PushPlace | null {
  const { remote, target } = hostTargetOf(path, remotes, preferences, { name: push.remote });
  if (!remote) return null;
  if (target)
    return {
      kind: "server",
      target,
      project: remote.project,
      url: projectUrl(remote, target.instance),
      main: hostTargetOf(path, remotes, preferences, { picked }).remote?.name === remote.name,
    };
  if (remote.host === "github.com")
    return {
      kind: "github",
      url: pages.github.create(`https://github.com/${encodedPath(remote.project)}`, push.branch),
    };
  return remote.host.includes("gitlab") ? { kind: "connect" } : null;
}

export function nextAfterPush(
  { target, url }: Pick<ServerPlace, "target" | "url">,
  found: PushedBranch | null,
  branch: string,
  environment: boolean,
): PushNext {
  const { open, create } = pages[target.provider];
  if (found?.requests.length === 1) return { kind: "view", request: found.requests[0] };
  if (found?.requests.length) return { kind: "choose", requests: found.requests };
  if (environment || found?.default) return { kind: "none" };
  if (!found) return url ? { kind: "web", unchecked: true, url: open(url, branch) } : { kind: "none" };
  return found.fork ? { kind: "web", unchecked: false, url: create(found.projectUrl, branch) } : { kind: "create" };
}
