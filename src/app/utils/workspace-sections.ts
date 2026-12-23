import type { DashboardSection } from "@/pages/dashboard/types/dashboard.types";
import type { RepoGroup } from "@/pages/repositories/utils/repo-groups";

export function workspaceSections(
  groups: RepoGroup[],
  open: string[],
  nameOf: (path: string) => string,
): DashboardSection[] {
  const listed = new Set<string>();
  const repositories = (paths: string[]) =>
    paths.flatMap((path) => {
      if (listed.has(path)) return [];
      listed.add(path);
      return [{ path, name: nameOf(path) }];
    });
  return [
    ...groups.map(({ id, name, paths }) => ({ id, name, repositories: repositories(paths) })),
    { id: null, name: null, repositories: repositories(open) },
  ].filter((section) => section.repositories.length > 0);
}
