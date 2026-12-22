import type { PipelineProvider } from "../components/PipelineShared";

export const selectionStorageKey = "forktail.pipelineSelection";

export function readSavedSelection(repositoryPath: string): { provider: PipelineProvider; remote: string } | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(selectionStorageKey) ?? "null");
    const entry = parsed?.[repositoryPath];
    if (entry && (entry.provider === "github" || entry.provider === "gitlab") && typeof entry.remote === "string") {
      return entry;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function saveSelection(repositoryPath: string, provider: PipelineProvider, remote: string) {
  try {
    const parsed = JSON.parse(localStorage.getItem(selectionStorageKey) ?? "{}");
    const next =
      parsed && typeof parsed === "object"
        ? { ...parsed, [repositoryPath]: { provider, remote } }
        : { [repositoryPath]: { provider, remote } };
    localStorage.setItem(selectionStorageKey, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}
