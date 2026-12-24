import { useEffect, useSyncExternalStore } from "react";
import { storedValue } from "@/core/preferences/stored-value";
import reviewApi from "../services/review.api";
import type { Mark } from "../types/review.types";
import { keepResult, readResults, sizeOf } from "../utils/review-results";
import { createRuns } from "../utils/review-runs";

const results = storedValue("forktail.reviewResults", readResults);

export const reviewRuns = createRuns(
  { run: reviewApi.run, cancel: (id) => void reviewApi.cancel(id) },
  {
    get: (key) => results.get()[key]?.run ?? null,
    set: (key, run) => results.update((all) => keepResult(all, key, { run }, Date.now())),
  },
  Date.now,
);

const watched = new Set<string>();
export const isWatched = (key: string) => watched.has(key);

const noMarks: Mark[] = [];
export const marksFor = (key: string) => results.get()[key]?.marks ?? noMarks;
export const changeMarks = (key: string, change: (marks: Mark[]) => Mark[]) =>
  results.update((all) => keepResult(all, key, { marks: change(all[key]?.marks ?? noMarks) }, Date.now()));

export function useReviewRun(key: string, visible: boolean) {
  const marks = results.use()[key]?.marks ?? noMarks;
  useEffect(() => {
    if (!visible) return;
    watched.add(key);
    return () => void watched.delete(key);
  }, [key, visible]);
  const read = () => reviewRuns.get(key);
  return { run: useSyncExternalStore(reviewRuns.subscribe, read, read), marks };
}

export function useSavedReviews() {
  const all = results.use();
  return { count: Object.keys(all).length, size: sizeOf(all), clear: () => results.update(() => ({})) };
}
