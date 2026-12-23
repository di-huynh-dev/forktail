import { useCallback, useEffect, useRef, useState } from "react";
import type { History, LastFetch } from "@/core/types/git.types";
import { useGitPreferences } from "@/core/preferences/git-preferences";
import branchesApi from "@/pages/branches/services/api";
import type { RemoteInfo } from "@/pages/branches/types/branches.types";

export function useRepositoryState({
  bare,
  repositoryPath,
  refreshRevision,
  active,
}: {
  bare: boolean;
  repositoryPath: string;
  refreshRevision: number;
  active: boolean;
}) {
  const [history, setHistory] = useState<History | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  // Last fetch from FETCH_HEAD (seconds), and a clock so "N min ago" keeps moving.
  const { autoFetchMinutes, autoPrune } = useGitPreferences();
  // The last background fetch that failed, shown on the fetch time in the status bar until a fetch succeeds.
  const [backgroundFetchError, setBackgroundFetchError] = useState<string | null>(null);
  const [lastFetch, setLastFetch] = useState<LastFetch | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const lastAttempt = useRef(0);
  useEffect(() => {
    if (bare) return;
    let current = true;
    branchesApi
      .lastFetch({ path: repositoryPath })
      .then((value) => {
        if (current) setLastFetch(value);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [repositoryPath, refreshRevision, bare]);
  useEffect(() => {
    if (!active) return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [active]);
  const receiveHistory = useCallback((value: History) => {
    setHistory(value);
    setUpdatedAt(new Date());
  }, []);
  // Remotes from the config, so one without fetched branches is listed too.
  const [remoteList, setRemoteList] = useState<RemoteInfo[]>([]);
  useEffect(() => {
    if (bare) return;
    let current = true;
    branchesApi
      .remotes({ path: repositoryPath })
      .then((value) => {
        if (current) setRemoteList(value);
      })
      .catch(() => {
        if (current) setRemoteList([]);
      });
    return () => {
      current = false;
    };
  }, [repositoryPath, refreshRevision, bare]);
  const remoteOf = (name: string) =>
    remoteList
      .map((remote) => remote.name)
      .filter((remote) => name.startsWith(`${remote}/`))
      .sort((a, b) => b.length - a.length)[0] ?? name.split("/")[0];
  const [sync, setSync] = useState<{ ahead: number; behind: number; published: number } | null>(null);
  useEffect(() => {
    let current = true;
    branchesApi
      .syncStatus({ path: repositoryPath })
      .then((value) => {
        if (current) setSync(value);
      })
      .catch(() => {
        if (current) setSync(null);
      });
    return () => {
      current = false;
    };
  }, [repositoryPath, refreshRevision]);
  return {
    history,
    updatedAt,
    autoFetchMinutes,
    autoPrune,
    backgroundFetchError,
    setBackgroundFetchError,
    lastFetch,
    clock,
    lastAttempt,
    receiveHistory,
    remoteList,
    remoteOf,
    sync,
  };
}
