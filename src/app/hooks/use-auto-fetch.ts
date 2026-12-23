import { type Dispatch, type RefObject, type SetStateAction, useEffect, useRef } from "react";
import gitApi from "@/core/services/git.api";
import type { History, LastFetch } from "@/core/types/git.types";

// One background fetch at a time across every open repository, so tabs never fetch in parallel.
let backgroundFetchRunning = false;
// Counters older than this read as possibly stale.
const staleFetchSeconds = 15 * 60;

export function useAutoFetch({
  active,
  bare,
  autoFetchMinutes,
  operation,
  mutating,
  history,
  lastFetch,
  lastAttempt,
  repositoryPath,
  autoPrune,
  setBackgroundFetchError,
  onRefresh,
  clock,
}: {
  active: boolean;
  bare: boolean;
  autoFetchMinutes: number;
  operation: RefObject<boolean>;
  mutating: boolean;
  history: History | null;
  lastFetch: LastFetch | null;
  lastAttempt: RefObject<number>;
  repositoryPath: string;
  autoPrune: boolean;
  setBackgroundFetchError: Dispatch<SetStateAction<string | null>>;
  onRefresh: () => void;
  clock: number;
}) {
  // Only the active tab fetches in the background, silently, at most once per interval (also after a failure),
  // and never while another operation runs; switching back to a tab or the window catches up at once.
  const autoFetch = useRef(() => {});
  autoFetch.current = () => {
    if (!active || bare || !autoFetchMinutes || backgroundFetchRunning || operation.current || mutating) return;
    if (!history?.refs.some((reference) => reference.kind === "remote")) return;
    const interval = autoFetchMinutes * 60_000;
    if (
      (lastFetch !== null && Date.now() - lastFetch.at * 1000 < interval) ||
      Date.now() - lastAttempt.current < interval
    )
      return;
    backgroundFetchRunning = true;
    lastAttempt.current = Date.now();
    // A remote that fails does not stop the others; the failure stays visible in the status bar.
    gitApi
      .fetch({ path: repositoryPath, remote: null, prune: autoPrune })
      .then(
        () => setBackgroundFetchError(null),
        (error) => setBackgroundFetchError(String(error)),
      )
      .finally(() => {
        backgroundFetchRunning = false;
        onRefresh();
      });
  };
  useEffect(() => {
    autoFetch.current();
  }, [active, clock, lastFetch, autoFetchMinutes, history]);
  useEffect(() => {
    const focus = () => autoFetch.current();
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  const fetchAge = lastFetch === null || lastFetch.failed ? null : clock / 1000 - lastFetch.at;
  const fetchStale = fetchAge === null || fetchAge > staleFetchSeconds;
  return { fetchStale };
}
