import type { RepositoryStatus } from "@/core/types/git.types";
import type { DashboardRepository, DashboardSection } from "@/pages/dashboard/types/dashboard.types";

export function distinctSections(
  sections: DashboardSection[],
  statuses: Record<string, Pick<RepositoryStatus, "root">>,
): DashboardSection[] {
  const roots = new Set<string>();
  return sections
    .map((section) => ({
      ...section,
      repositories: section.repositories.filter(({ path }) => {
        const root = statuses[path]?.root;
        if (!root) return true;
        if (roots.has(root)) return false;
        roots.add(root);
        return true;
      }),
    }))
    .filter(({ repositories }) => repositories.length > 0);
}

export function folderHints(repositories: DashboardRepository[]): Record<string, string> {
  const count = (name: string) => repositories.filter((repository) => repository.name === name).length;
  return Object.fromEntries(
    repositories
      .filter(({ name }) => count(name) > 1)
      .map(({ path }) => [path, path.split(/[\\/]/).filter(Boolean).slice(-2)[0]]),
  );
}

const projectProblems = ["not_found", "forbidden", "remote_missing", "invalid_remote", "repository", "invalid_request"];
export const networkNotice = (errors: (string | null | undefined)[]): string | null =>
  errors.find((error) => error && !projectProblems.includes(error.split(".").pop()!)) ?? null;
