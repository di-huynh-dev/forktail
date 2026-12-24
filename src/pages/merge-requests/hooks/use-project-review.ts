import { useMemo } from "react";
import { storedValue } from "@/core/preferences/stored-value";
import type { ProjectReview } from "../types/review.types";
import { readProject, readProjects, saveProject } from "../utils/review-settings";

const saved = storedValue("forktail.reviewProjects", readProjects);

export type ChangeReview = (
  value: Partial<ProjectReview> | ((current: ProjectReview) => Partial<ProjectReview>),
) => void;

export function useProjectReview(key: string) {
  const all = saved.use();
  const review = useMemo(() => readProject(all, key), [all, key]);
  const change: ChangeReview = (value) =>
    saved.update((projects) => {
      const current = readProject(projects, key);
      return saveProject(projects, key, { ...current, ...(typeof value === "function" ? value(current) : value) });
    });
  return { review, change };
}
