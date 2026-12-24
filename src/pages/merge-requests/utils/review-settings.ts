import type { HostTarget } from "@/core/hosting/hosting";
import { readRecord } from "@/core/preferences/stored-value";
import type { ProjectReview } from "../types/review.types";
import { isCheckId } from "./findings";

export const projectKey = ({ instance }: Pick<HostTarget, "instance">, project: string) => `${instance}|${project}`;

export type SavedProjects = Record<string, unknown>;

export const readProjects = (raw: string | null): SavedProjects => Object.fromEntries(readRecord(raw));

const texts = (value: unknown) =>
  Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === "string"))] : [];

export function readProject(all: SavedProjects, key: string): ProjectReview {
  const saved = all[key] as Partial<Record<keyof ProjectReview, unknown>> | null | undefined;
  return {
    checksOff: texts(saved?.checksOff).filter(isCheckId),
    ai: saved?.ai === true,
    rulesOff: texts(saved?.rulesOff),
    rules: typeof saved?.rules === "string" ? saved.rules : "",
  };
}

export function saveProject(all: SavedProjects, key: string, value: ProjectReview): SavedProjects {
  const { [key]: _, ...others } = all;
  const changed = value.checksOff.length || value.ai || value.rulesOff.length || value.rules;
  return changed ? { ...others, [key]: value } : others;
}
