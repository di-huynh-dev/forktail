import type { GitHubRemote } from "@/core/github/github";
import type { GitLabRemote } from "@/core/gitlab/gitlab";
import type { HostConnection, HostProvider, HostRemote, HostTarget } from "./hosting";

type SavedRemote = { remote?: string; bindings: Record<string, string> };
type SavedRemotes = { gitlab?: SavedRemote; github?: SavedRemote };
type HostAccounts = { connections: HostConnection[]; repositories: Record<string, SavedRemote> };

export type RemotePick = { provider: HostProvider; remote: string };
export type HostPreferences = Record<HostProvider, HostAccounts>;
export type FoundRemotes = { gitlab: GitLabRemote[]; github: GitHubRemote[] };
export type NamedRemote = Omit<HostRemote, "instance"> & { instance: string | null };

export function unifyRemotes(remotes: FoundRemotes, saved: SavedRemotes): HostRemote[] {
  const unified: HostRemote[] = [];
  for (const provider of ["github", "gitlab"] as const) {
    for (const { name, host, project, instance: known, origin } of remotes[provider]) {
      const instance = saved[provider]?.bindings[name] ?? known;
      if (instance) unified.push({ provider, name, host, project, instance, origin });
    }
  }
  return unified;
}

export function chooseRemote<Remote extends { provider: HostProvider; name: string }>(
  remotes: Remote[],
  saved: SavedRemotes,
  picked: RemotePick | null,
): Remote | undefined {
  const find = (provider: HostProvider, name: string | undefined) =>
    remotes.find((remote) => remote.provider === provider && remote.name === name);
  return (
    (picked && find(picked.provider, picked.remote)) ||
    find("github", saved.github?.remote) ||
    find("gitlab", saved.gitlab?.remote) ||
    remotes.find((remote) => remote.name === "origin") ||
    (remotes.length === 1 ? remotes[0] : undefined)
  );
}

function readRemotes(path: string, remotes: FoundRemotes, preferences: HostPreferences) {
  const saved = { gitlab: preferences.gitlab.repositories[path], github: preferences.github.repositories[path] };
  const connectionOf = ({ provider, instance }: NamedRemote) =>
    preferences[provider].connections.find((item) => item.instance === instance) ?? null;
  const known: NamedRemote[] = unifyRemotes(remotes, saved);
  const connected = known.filter(connectionOf);
  const unknown = remotes.gitlab.map((remote): NamedRemote => ({ provider: "gitlab", ...remote }));
  const named = (name: string) => [...connected, ...known, ...unknown].find((item) => item.name === name);
  return { saved, connectionOf, known, connected, named };
}

export function listRemotes(path: string, remotes: FoundRemotes, preferences: HostPreferences): NamedRemote[] {
  const { named } = readRemotes(path, remotes, preferences);
  return remotes.gitlab.flatMap(({ name }) => named(name) ?? []);
}

export function hostTargetOf(
  path: string,
  remotes: FoundRemotes,
  preferences: HostPreferences,
  { name = null, picked = null }: { name?: string | null; picked?: RemotePick | null } = {},
) {
  const { saved, connectionOf, known, connected, named } = readRemotes(path, remotes, preferences);
  const remote =
    name === null ? (chooseRemote(connected, saved, picked) ?? chooseRemote(known, saved, picked)) : named(name);
  const connection = remote ? connectionOf(remote) : null;
  const target: HostTarget | null =
    remote?.instance && connection
      ? { provider: remote.provider, path, remote: remote.name, instance: remote.instance }
      : null;
  return { remote, connection, target };
}
