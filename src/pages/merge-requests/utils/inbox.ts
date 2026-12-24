import { profileOf, stageOf, stages, type ProjectProfiles } from "@/core/environments/project-profiles";
import type { InboxEntry, InboxFilter, InboxProject } from "../types/merge-requests.types";
import { fromFork } from "./merge";

const isMine = ({ project, request }: InboxEntry) => request.author?.username === project.username;
const matches: Record<InboxFilter, (entry: InboxEntry) => boolean> = {
  waiting: (entry) => !entry.request.draft && !isMine(entry),
  mine: isMine,
  all: () => true,
};
export const inboxFilters = Object.keys(matches) as InboxFilter[];

export function inboxEntries(projects: InboxProject[], filter: InboxFilter, profiles: ProjectProfiles): InboxEntry[] {
  const rank = ({ project, request }: InboxEntry) => {
    const stage = stageOf(profileOf(profiles, project.path), request.target_branch);
    return stage ? stages.indexOf(stage) : -1;
  };
  return projects
    .flatMap((project) => (project.requests ?? []).map((request) => ({ project, request })))
    .filter(matches[filter])
    .sort((a, b) => rank(b) - rank(a) || (a.request.created_at ?? "").localeCompare(b.request.created_at ?? ""));
}

const projectKey = (project: InboxProject) => JSON.stringify([project.target.instance, project.project]);

export function mergeProjects(known: InboxProject[], found: InboxProject[]): InboxProject[] {
  const requests = new Map(known.map((project) => [projectKey(project), project.requests]));
  const distinct = new Map<string, InboxProject>();
  for (const project of found) {
    const key = projectKey(project);
    const clones = [...(distinct.get(key)?.clones ?? []), project.path];
    const first = distinct.get(key) ?? { ...project, requests: requests.get(key) ?? project.requests };
    distinct.set(key, { ...first, clones });
  }
  return [...distinct.values()];
}

export type WaitingRequest = {
  iid: number;
  title: string;
  stage: "staging" | "production";
  source: string | null;
  target: string;
};

export function waitingFor(projects: InboxProject[], profiles: ProjectProfiles): Record<string, WaitingRequest[]> {
  return Object.fromEntries(
    projects.flatMap(({ path, clones, requests }) => {
      const waiting = (requests ?? []).flatMap((request) => {
        const { iid, title, target_branch: target } = request;
        const stage = stageOf(profileOf(profiles, path), target);
        const source = fromFork(request) ? null : request.source_branch;
        return stage === "staging" || stage === "production" ? [{ iid, title, stage, source, target }] : [];
      });
      return waiting.length ? (clones ?? [path]).map((clone) => [clone, waiting]) : [];
    }),
  );
}
