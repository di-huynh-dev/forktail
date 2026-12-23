import type { useI18n } from "@/core/i18n/i18n";
import type { LastFetch, RepositoryStatus } from "@/core/types/git.types";

export type FetchTarget = { path: string; key: string; shared: string[] };
export type FetchResult = { path: string; name: string; error: string | null };

export const nothingToFetch = "fetch.error.noRemotes";
export const hasNoRemotes = (error: string | null) => !!error?.includes(nothingToFetch);
const namedFailures = 3;

export type FetchError = { text: string; at: number };
export const currentError = (error: FetchError | null | undefined, lastFetch: LastFetch | null | undefined) =>
  !error || (lastFetch && !lastFetch.failed && lastFetch.at * 1000 > error.at) ? null : error.text;

export function fetchTargets(
  paths: string[],
  statuses: Record<string, RepositoryStatus>,
  busy: (path: string) => boolean,
): FetchTarget[] {
  const targets = new Map<string, FetchTarget>();
  for (const path of paths) {
    const status = statuses[path];
    if (status?.problem || status?.bare || status?.mirror || busy(path)) continue;
    const key = status?.commonDir ?? path;
    if (targets.has(key)) continue;
    const shared = Object.values(statuses).filter(({ commonDir }) => commonDir && commonDir === key);
    targets.set(key, { path, key, shared: shared.length ? shared.map((entry) => entry.path) : [path] });
  }
  return [...targets.values()];
}

export function fetchSummary(
  results: Pick<FetchResult, "name" | "error">[],
  t: ReturnType<typeof useI18n>["t"],
): { error: boolean; title?: string; text: string } {
  const fetched = results.filter(({ error }) => !hasNoRemotes(error));
  if (!fetched.length) return { error: false, text: t(nothingToFetch) };
  const failed = fetched.filter(({ error }) => error).map(({ name }) => name);
  if (!failed.length) return { error: false, text: t("groups.fetchCompleted", { count: fetched.length }) };
  const names = failed.slice(0, namedFailures).join(", ");
  const others = failed.length - namedFailures;
  return {
    error: true,
    title: t("dashboard.fetchFailedCount", { count: failed.length }),
    text: others > 0 ? t("dashboard.namesAndMore", { names, count: others }) : names,
  };
}
