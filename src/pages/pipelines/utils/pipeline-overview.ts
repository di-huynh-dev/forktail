import { stageOf, stages, type ProjectProfile } from "@/core/environments/project-profiles";
import { activeStatus, type Pipeline } from "@/core/gitlab/gitlab";
import { normalizeGitHubStatus, type GitHubRun } from "@/core/github/github";

export type BranchPipeline = {
  id: number;
  branch: string;
  workflow: string | null;
  status: string;
  sha: string;
  createdAt: number;
  url: string;
};
export type PipelineSummary = {
  failed: BranchPipeline[];
  active: BranchPipeline | null;
  latest: BranchPipeline | null;
};

export const recentFailure = 14 * 24 * 60 * 60_000;
const usualBranches = ["dev", "develop", "staging", "main", "master"];

export function watchedBranches(
  profile: ProjectProfile | null,
  status: { branch: string | null; upstream: string | null } | null,
  remote: string,
): string[] {
  const environments = [...stages.flatMap((stage) => profile?.[stage] ?? []), ...usualBranches];
  const prefix = `${remote}/`;
  const current = status?.upstream?.startsWith(prefix) ? status.upstream.slice(prefix.length) : status?.branch;
  const names = environments
    .filter((name) => stageOf(profile, name))
    .sort((a, b) => stages.indexOf(stageOf(profile, a)!) - stages.indexOf(stageOf(profile, b)!));
  return [...new Set(current ? [...names, current] : names)];
}

export const gitLabPipelines = (items: Pipeline[]): BranchPipeline[] =>
  items.map(({ id, ref, status, sha, created_at, web_url }) => ({
    id,
    branch: ref,
    workflow: null,
    status,
    sha,
    createdAt: Date.parse(created_at),
    url: web_url,
  }));

export const gitHubPipelines = (items: GitHubRun[]): BranchPipeline[] =>
  items
    .filter(({ event }) => !event?.startsWith("pull_request"))
    .map(({ id, ref, workflow_name, status, conclusion, sha, created_at, html_url }) => ({
      id,
      branch: ref,
      workflow: workflow_name,
      status: normalizeGitHubStatus(status, conclusion),
      sha,
      createdAt: Date.parse(created_at),
      url: html_url,
    }));

export function newestByBranch(pipelines: BranchPipeline[], branches: string[]): BranchPipeline[] {
  const newestFirst = [...pipelines].sort((a, b) => b.id - a.id);
  return branches.flatMap((branch) => {
    const seen = new Set<string | null>();
    return newestFirst.filter((item) => {
      if (item.branch !== branch || seen.has(item.workflow)) return false;
      seen.add(item.workflow);
      return true;
    });
  });
}

export function pipelineSummary(newest: BranchPipeline[], now: number): PipelineSummary {
  const newestFirst = [...newest].sort((a, b) => b.createdAt - a.createdAt);
  return {
    failed: newest.filter(({ status, createdAt }) => status === "failed" && now - createdAt <= recentFailure),
    active: newestFirst.find(({ status }) => activeStatus(status)) ?? null,
    latest: newestFirst[0] ?? null,
  };
}

export function branchesToAsk(pipelines: BranchPipeline[], branches: string[], more: boolean, now: number): string[] {
  const oldest = Math.min(...pipelines.map(({ createdAt }) => createdAt));
  if (!more || now - oldest > recentFailure) return [];
  if (pipelines.some(({ workflow }) => workflow !== null)) return branches;
  return branches.filter((branch) => !pipelines.some((item) => item.branch === branch));
}

export type PipelineAnswer = { items: BranchPipeline[]; more: boolean };

export async function collectPipelines(
  ask: (reference: string) => Promise<PipelineAnswer>,
  branches: string[],
  now: number,
): Promise<BranchPipeline[]> {
  const first = await ask("");
  const others = await Promise.all(branchesToAsk(first.items, branches, first.more, now).map(ask));
  return [first, ...others].flatMap(({ items }) => items);
}
