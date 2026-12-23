import { useEffect, useRef, useState } from "react";
import { gitPreferences } from "@/core/preferences/git-preferences";
import gitApi from "@/core/services/git.api";
import type { RepositoryStatus } from "@/core/types/git.types";
import { runLimited } from "@/core/utils/run-limited";
import { fetchTargets, hasNoRemotes, type FetchResult, type FetchTarget } from "../utils/workspace-fetch";

const parallelFetches = 4;

export function useWorkspaceFetch({
  statuses,
  read,
  nameOf,
  isBusy,
  onOperation,
  onRefreshPath,
}: {
  statuses: Record<string, RepositoryStatus>;
  read: (paths: string[]) => Promise<Record<string, RepositoryStatus>>;
  nameOf: (path: string) => string;
  isBusy: (path: string) => boolean;
  onOperation: (path: string, busy: boolean) => void;
  onRefreshPath: (path: string) => void;
}) {
  const [fetching, setFetching] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const running = useRef(new Map<string, { path: string; request: Promise<string | null> }>());
  const known = useRef(statuses);
  useEffect(() => {
    known.current = statuses;
  });

  function fetchOne({ path, key, shared }: FetchTarget): Promise<string | null> {
    const current = running.current.get(key);
    if (current) return current.request;
    const request = (async () => {
      setFetching((paths) => new Set([...paths, ...shared]));
      onOperation(path, true);
      const error = await gitApi.fetch({ path, remote: null, prune: gitPreferences().autoPrune }).then(
        () => null,
        (cause) => String(cause).replace(/^Error: /, ""),
      );
      running.current.delete(key);
      onOperation(path, false);
      shared.forEach(onRefreshPath);
      await read(shared);
      const shown = hasNoRemotes(error) ? null : error;
      setErrors((errors) => ({ ...errors, ...Object.fromEntries(shared.map((entry) => [entry, shown])) }));
      setFetching((paths) => new Set([...paths].filter((entry) => !shared.includes(entry))));
      return error;
    })();
    running.current.set(key, { path, request });
    return request;
  }

  async function fetchPaths(paths: string[], onProgress: (done: number, total: number) => void) {
    const unread = paths.filter((path) => !known.current[path]);
    const current = unread.length ? await read(unread) : known.current;
    const own = new Set([...running.current.values()].map(({ path }) => path));
    const targets = fetchTargets(paths, current, (path) => isBusy(path) && !own.has(path));
    const results: FetchResult[] = [];
    onProgress(0, targets.length);
    await runLimited(targets, parallelFetches, async (target) => {
      const error = await fetchOne(target);
      results.push({ path: target.path, name: nameOf(target.path), error });
      onProgress(results.length, targets.length);
    });
    const failed = Object.fromEntries(
      results.flatMap(({ path, error }) => {
        const target = targets.find((entry) => entry.path === path)!;
        return error && !hasNoRemotes(error) ? target.shared.map((entry) => [entry, error]) : [];
      }),
    ) as Record<string, string>;
    return { results, failed };
  }

  return { fetching, errors, fetchPaths };
}
