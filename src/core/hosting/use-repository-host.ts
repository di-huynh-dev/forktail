import { useLoaded } from "@/core/utils/use-loaded";
import { readHostRemotes, useHostPreferences } from "./accounts";
import { hostTargetOf, listRemotes } from "./remotes";
import { readSavedSelection } from "./selection";
import { wordingOf, wordingOfRemotes } from "./wording";

const noRemotes = { gitlab: [], github: [] };

export type RepositoryHost = ReturnType<typeof useRepositoryHost>;

export function useRepositoryHost({
  path,
  name = null,
  revision,
  active = true,
}: {
  path: string;
  name?: string | null;
  revision: unknown;
  active?: boolean;
}) {
  const preferences = useHostPreferences();
  const servers = [preferences.gitlab, preferences.github].map(({ connections }) => connections.map((c) => c.instance));
  const read = useLoaded(active ? JSON.stringify([path, servers, revision]) : null, () =>
    readHostRemotes(path, preferences),
  );
  const found = read?.value ?? noRemotes;
  const { remote, target } = hostTargetOf(path, found, preferences, { name, picked: readSavedSelection(path) });
  const remotes = read?.value ? listRemotes(path, found, preferences) : null;
  return {
    loading: !read,
    error: read?.error ?? null,
    remotes,
    remote,
    target,
    wording: remotes ? wordingOfRemotes(remote ? [remote] : remotes) : wordingOf(preferences),
  };
}
