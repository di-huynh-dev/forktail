import type { ProjectProfiles } from "@/core/environments/project-profiles";
import type { HostProvider } from "@/core/hosting/hosting";
import type { InboxEntry, InboxProject } from "../types/merge-requests.types";
import { inboxEntries } from "./inbox";

export type ProjectReviews = { provider: HostProvider; entries: InboxEntry[] | null; error: string | null };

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
      const { provider } = project.target;
      return [
        path,
        {
          provider,
          entries: project.requests && waiting.filter((entry) => entry.project === project),
          error: project.error && `${provider}.error.${project.error.code}`,
        },
      ];
    }),
  );
}
