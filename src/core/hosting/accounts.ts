import { useMemo } from "react";
import { getGitHubPreferences, useGitHubPreferences } from "@/core/github/github-preferences";
import { getGitLabPreferences, useGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import gitApi from "@/core/services/git.api";
import type { FoundRemotes, HostPreferences } from "./remotes";

export const getHostPreferences = (): HostPreferences => ({
  gitlab: getGitLabPreferences(),
  github: getGitHubPreferences(),
});

export function useHostPreferences(): HostPreferences {
  const gitlab = useGitLabPreferences();
  const github = useGitHubPreferences();
  return useMemo(() => ({ gitlab, github }), [gitlab, github]);
}

export async function readHostRemotes(path: string, { gitlab, github }: HostPreferences): Promise<FoundRemotes> {
  const [onGitLab, onGitHub] = await Promise.all([
    gitApi.gitlabRemotes({ path, instances: gitlab.connections.map(({ instance }) => instance) }),
    gitApi.githubRemotes({ path, instances: github.connections.map(({ instance }) => instance) }),
  ]);
  return { gitlab: onGitLab, github: onGitHub };
}
