import type { RepositoryHost } from "@/core/hosting/use-repository-host";

export function requestsButton({ wording, target, remotes }: Pick<RepositoryHost, "wording" | "target" | "remotes">) {
  if (wording === "gitlab") return "dialog";
  if (target || !remotes) return "page";
  return remotes.length ? "connect" : "noRemote";
}
