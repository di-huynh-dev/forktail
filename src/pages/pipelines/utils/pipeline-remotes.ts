import type { GitLabRemote } from "@/core/gitlab/gitlab";
import type { PipelineProvider, UnifiedRemote } from "../components/PipelineShared";
import type { GitHubRemote } from "./github";

type SavedRemote = { remote?: string; bindings: Record<string, string> };
type SavedRemotes = { gitlab?: SavedRemote; github?: SavedRemote };

export function unifyRemotes(
  remotes: { gitlab: GitLabRemote[]; github: GitHubRemote[] },
  saved: SavedRemotes,
): UnifiedRemote[] {
  const unified: UnifiedRemote[] = [];
  for (const provider of ["github", "gitlab"] as const) {
    for (const { name, host, project, instance: known, origin } of remotes[provider]) {
      const instance = saved[provider]?.bindings[name] ?? known;
      if (instance) unified.push({ provider, name, host, project, instance, origin });
    }
  }
  return unified;
}

export function choosePipelineRemote(
  remotes: UnifiedRemote[],
  saved: SavedRemotes,
  picked: { provider: PipelineProvider; remote: string } | null,
): UnifiedRemote | undefined {
  const find = (provider: PipelineProvider, name: string | undefined) =>
    remotes.find((remote) => remote.provider === provider && remote.name === name);
  return (
    (picked && find(picked.provider, picked.remote)) ||
    find("github", saved.github?.remote) ||
    find("gitlab", saved.gitlab?.remote) ||
    remotes.find((remote) => remote.name === "origin") ||
    (remotes.length === 1 ? remotes[0] : undefined)
  );
}
