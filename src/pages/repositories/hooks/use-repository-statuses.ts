import { useCallback, useEffect, useRef, useState } from "react";
import type { RepositoryStatus } from "@/core/types/git.types";
import { runLimited } from "@/core/utils/run-limited";
import { usePolling } from "@/core/utils/use-polling";
import repositoriesApi from "../services/api";

const parallelReads = 4;
const refreshDelay = 60_000;

const unreadable = (path: string, error: string): RepositoryStatus => ({
  path,
  root: null,
  commonDir: null,
  bare: false,
  mirror: false,
  branch: null,
  head: null,
  upstream: null,
  upstreamHead: null,
  upstreamGone: false,
  ahead: 0,
  behind: 0,
  changes: 0,
  untracked: 0,
  conflicts: 0,
  operation: null,
  lastFetch: null,
  shallow: false,
  stashes: [],
  problem: "unreadable",
  error,
});

export function useRepositoryStatuses({ paths, active }: { paths: string[]; active: boolean }) {
  const [statuses, setStatuses] = useState<Record<string, RepositoryStatus>>({});
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const latest = useRef(new Map<string, Promise<void>>());
  const known = useRef(statuses);

  const readOne = useCallback((path: string) => {
    const request: Promise<void> = repositoriesApi
      .groupStatus({ paths: [path] })
      .then(
        ([found]) => found ?? unreadable(path, ""),
        (cause) => unreadable(path, String(cause)),
      )
      .then((status) => {
        if (latest.current.get(path) !== request) return latest.current.get(path);
        known.current = { ...known.current, [path]: status };
        setStatuses(known.current);
      });
    latest.current.set(path, request);
    return request;
  }, []);
  const read = useCallback(
    async (targets: string[]) => {
      await runLimited(targets, parallelReads, readOne);
      setUpdatedAt(Date.now());
      return known.current;
    },
    [readOne],
  );

  const key = paths.join("\n");
  const readAll = useCallback(() => read(key.split("\n").filter(Boolean)), [key, read]);
  useEffect(() => {
    if (!active) return;
    void readAll();
    const focus = () => void readAll();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [active, readAll]);
  usePolling(() => void readAll(), active ? refreshDelay : null);

  return { statuses, updatedAt, read, readAll };
}
