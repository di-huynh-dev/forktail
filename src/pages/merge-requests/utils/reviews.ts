import type { ProjectProfiles } from "@/core/environments/project-profiles";
import type { InboxEntry, InboxProject } from "../types/merge-requests.types";
import { inboxEntries } from "./inbox";

export type ProjectReviews = { entries: InboxEntry[] | null; error: string | null };

export function reviewsOf(
  projects: InboxProject[] | null,
  paths: string[],
  profiles: ProjectProfiles,
): Record<string, ProjectReviews | null> {
  if (!projects) return {};
  const waiting = inboxEntries(projects, "waiting", profiles);
  return Object.fromEntries(
    paths.map((path) => {
      const project = projects.find(({ clones }) => clones.includes(path));
      if (!project) return [path, null];
      return [
        path,
        {
          entries: project.requests && waiting.filter((entry) => entry.project === project),
          error: project.error && `gitlab.error.${project.error.code}`,
        },
      ];
    }),
  );
}
