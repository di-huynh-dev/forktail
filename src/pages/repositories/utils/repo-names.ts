import type { RepositoryTab } from "./repository-session";

export const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
export const nameOf = (path: string, tabs: RepositoryTab[]) =>
  tabs.find((tab) => tab.repository.path === path)?.repository.name ?? baseName(path);
