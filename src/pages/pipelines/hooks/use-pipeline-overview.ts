import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { profileOf, type ProjectProfiles } from "@/core/environments/project-profiles";
import { activeStatus, pollDelay } from "@/core/gitlab/gitlab";
import { useGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import gitApi from "@/core/services/git.api";
import { perHost } from "@/core/utils/per-host";
import { runLimited } from "@/core/utils/run-limited";
import { useActiveRefresh } from "@/core/utils/use-active-refresh";
import type { PipelineProvider, UnifiedRemote } from "../components/PipelineShared";
import pipelinesApi from "../services/api";
import { gitHubError } from "../utils/github";
import { useGitHubPreferences } from "../utils/github-preferences";
import {
  collectPipelines,
  gitHubPipelines,
  gitLabPipelines,
  newestByBranch,
  watchedBranches,
  type BranchPipeline,
} from "../utils/pipeline-overview";
import { choosePipelineRemote, unifyRemotes } from "../utils/pipeline-remotes";
import { readSavedSelection } from "../utils/pipeline-selection";

const parallelReads = 4;

export type ProjectPipelines = {
  provider: PipelineProvider;
  instance: string;
  newest: BranchPipeline[] | null;
  error: string | null;
};
type ProjectAnswer = Omit<ProjectPipelines, "newest"> & { remote: string; pipelines: BranchPipeline[] | null };
export type OverviewRepository = { path: string; branch: string | null; upstream: string | null };

const listPipelines = (path: string, { provider, name, instance }: UnifiedRemote, reference: string) => {
  const target = { path, remote: name, instance };
  return provider === "gitlab"
    ? pipelinesApi
        .gitlabPipelines({ target, pageNumber: 1, reference, status: "" })
        .then(({ items, nextPage }) => ({ items: gitLabPipelines(items), more: nextPage !== null }))
    : pipelinesApi
        .githubRuns({ target, pageNumber: 1, branch: reference, status: "", workflowId: null })
        .then(({ items, nextPage }) => ({ items: gitHubPipelines(items), more: nextPage !== null }));
};

export function usePipelineOverview({
  repositories,
  profiles,
  active,
}: {
  repositories: OverviewRepository[];
  profiles: ProjectProfiles;
  active: boolean;
}) {
  const gitlab = useGitLabPreferences();
  const github = useGitHubPreferences();
  const connected = gitlab.connections.length + github.connections.length > 0;
  const [answers, setAnswers] = useState<Record<string, ProjectAnswer | null>>({});
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const latest = useRef({ repositories, profiles });
  useEffect(() => {
    latest.current = { repositories, profiles };
  });
  const runs = useRef(0);
  const pausedUntil = useRef(new Map<string, number>());
  const key = repositories.map(({ path }) => path).join("\n");

  const connectedRemote = useCallback(
    async (path: string) => {
      const [gitlabRemotes, githubRemotes] = await Promise.all([
        gitApi.gitlabRemotes({ path, instances: gitlab.connections.map(({ instance }) => instance) }).catch(() => []),
        pipelinesApi
          .githubRemotes({ path, instances: github.connections.map(({ instance }) => instance) })
          .catch(() => []),
      ]);
      const saved = { gitlab: gitlab.repositories[path], github: github.repositories[path] };
      const remotes = unifyRemotes({ gitlab: gitlabRemotes, github: githubRemotes }, saved);
      const remote = choosePipelineRemote(remotes, saved, readSavedSelection(path));
      const { connections } = remote?.provider === "github" ? github : gitlab;
      return remote && connections.some(({ instance }) => instance === remote.instance) ? remote : null;
    },
    [gitlab, github],
  );

  const refresh = useCallback(async () => {
    const run = ++runs.current;
    const current = () => runs.current === run;
    if (!connected) {
      setAnswers({});
      return;
    }
    const update = (path: string, change: (known: ProjectAnswer | null) => ProjectAnswer | null) =>
      setAnswers((answers) => ({ ...answers, [path]: change(answers[path] ?? null) }));
    await runLimited(key.split("\n").filter(Boolean), parallelReads, async (path) => {
      if (!current()) return;
      const remote = await connectedRemote(path);
      if (!current()) return;
      if (!remote) {
        update(path, () => null);
        return;
      }
      const { provider, name, instance } = remote;
      const show = (values: Partial<ProjectAnswer>) =>
        update(path, (known) => ({
          provider,
          instance,
          remote: name,
          pipelines: known?.instance === instance ? known.pipelines : null,
          error: null,
          ...values,
        }));
      if ((pausedUntil.current.get(instance) ?? 0) > Date.now()) return;
      const { repositories, profiles } = latest.current;
      const status = repositories.find((repository) => repository.path === path) ?? null;
      const branches = watchedBranches(profileOf(profiles, path), status, name);
      try {
        const pipelines = await collectPipelines(
          (reference) => perHost(instance, () => listPipelines(path, remote, reference)),
          branches,
          Date.now(),
        );
        if (current()) show({ pipelines });
      } catch (cause) {
        const { code, retryAfter } = gitHubError(cause);
        if (retryAfter) pausedUntil.current.set(instance, Date.now() + retryAfter * 1000);
        if (current()) show({ error: `${provider}.error.${code}` });
      }
    });
    if (current()) setUpdatedAt(Date.now());
  }, [connected, connectedRemote, key]);

  const projects = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(answers).map(([path, answer]): [string, ProjectPipelines | null] => {
          if (!answer) return [path, null];
          const { provider, instance, remote, pipelines, error } = answer;
          const status = repositories.find((repository) => repository.path === path) ?? null;
          const branches = watchedBranches(profileOf(profiles, path), status, remote);
          return [path, { provider, instance, error, newest: pipelines && newestByBranch(pipelines, branches) }];
        }),
      ),
    [answers, repositories, profiles],
  );
  const running = Object.values(projects).some((project) =>
    project?.newest?.some(({ status }) => activeStatus(status)),
  );
  useActiveRefresh(refresh, active, pollDelay(running));

  return { connected, projects, updatedAt, refresh };
}
