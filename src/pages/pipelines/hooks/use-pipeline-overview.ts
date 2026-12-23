import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { profileOf, type ProjectProfiles } from "@/core/environments/project-profiles";
import { activeStatus, pollDelay } from "@/core/gitlab/gitlab";
import { useGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import gitApi from "@/core/services/git.api";
import { projectUrl } from "@/core/links/web-url";
import { perHost } from "@/core/utils/per-host";
import { runLimited } from "@/core/utils/run-limited";
import { useActiveRefresh } from "@/core/utils/use-active-refresh";
import { usePolling } from "@/core/utils/use-polling";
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
const overviewDelay = 180_000;

export type ProjectPipelines = {
  provider: PipelineProvider;
  instance: string;
  url: string | null;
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
  const asked = useRef(new Map<string, { remote: string; branches: string[] }>());
  const reading = useRef(new Set<string>());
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

  const readOne = useCallback(
    async (path: string, current: () => boolean) => {
      const update = (change: (known: ProjectAnswer | null) => ProjectAnswer | null) =>
        setAnswers((answers) => ({ ...answers, [path]: change(answers[path] ?? null) }));
      const remote = await connectedRemote(path);
      if (!current()) return;
      if (!remote) {
        update(() => null);
        return;
      }
      const { provider, name, instance } = remote;
      const url = projectUrl(remote, instance);
      const show = (values: Partial<ProjectAnswer>) =>
        update((known) => ({
          provider,
          instance,
          url,
          remote: name,
          pipelines: known?.instance === instance ? known.pipelines : null,
          error: null,
          ...values,
        }));
      if ((pausedUntil.current.get(instance) ?? 0) > Date.now()) {
        show({ error: `${provider}.error.rate_limit` });
        return;
      }
      const { repositories, profiles } = latest.current;
      const status = repositories.find((repository) => repository.path === path) ?? null;
      const branches = watchedBranches(profileOf(profiles, path), status, name);
      asked.current.set(path, { remote: name, branches });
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
    },
    [connectedRemote],
  );

  const refresh = useCallback(async () => {
    const run = ++runs.current;
    const current = () => runs.current === run;
    if (!connected) {
      setAnswers({});
      return;
    }
    await runLimited(key.split("\n").filter(Boolean), parallelReads, async (path) => {
      if (current()) await readOne(path, current);
    });
    if (current()) setUpdatedAt(Date.now());
  }, [connected, readOne, key]);

  const projects = useMemo(
    () =>
      Object.fromEntries(
        repositories.flatMap((status): [string, ProjectPipelines | null][] => {
          const { path } = status;
          const answer = answers[path];
          if (!answer) return answer === null ? [[path, null]] : [];
          const { provider, instance, url, remote, pipelines, error } = answer;
          const branches = watchedBranches(profileOf(profiles, path), status, remote);
          return [[path, { provider, instance, url, error, newest: pipelines && newestByBranch(pipelines, branches) }]];
        }),
      ),
    [answers, repositories, profiles],
  );
  useActiveRefresh(refresh, active, overviewDelay);

  const readAgain = useCallback(
    async (paths: string[]) => {
      const run = runs.current;
      const current = () => runs.current === run;
      const free = paths.filter((path) => !reading.current.has(path));
      free.forEach((path) => reading.current.add(path));
      await runLimited(free, parallelReads, (path) =>
        readOne(path, current).finally(() => reading.current.delete(path)),
      );
    },
    [readOne],
  );
  const running = Object.keys(projects).filter((path) =>
    projects[path]?.newest?.some(({ status }) => activeStatus(status)),
  );
  usePolling(() => void readAgain(running), active && running.length ? pollDelay(true) : null);

  const unasked = repositories
    .filter((status) => {
      const known = asked.current.get(status.path);
      if (!known) return false;
      const branches = watchedBranches(profileOf(profiles, status.path), status, known.remote);
      return branches.some((branch) => !known.branches.includes(branch));
    })
    .map(({ path }) => path)
    .join("\n");
  useEffect(() => {
    if (active && unasked) void readAgain(unasked.split("\n"));
  }, [active, unasked, readAgain]);

  return { connected, projects, updatedAt, refresh };
}
