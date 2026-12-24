import type { AiRequest } from "@/core/preferences/git-preferences";
import type { ProjectReview, RuleInput, RuleScope, RuleSet, RuleSource } from "../types/review.types";

const filled = (value: unknown): value is string => typeof value === "string" && !!value.trim();

function readSource(value: Partial<Record<"kind" | "path" | "text", unknown>> | null): RuleSource | null {
  if (value?.kind === "file" && filled(value.path)) return { kind: "file", path: value.path };
  if (value?.kind === "text" && typeof value.text === "string") return { kind: "text", text: value.text };
  return null;
}

function readScope(value: Partial<Record<"kind" | "group" | "project", unknown>> | null): RuleScope | null {
  if (value?.kind === "all") return { kind: "all" };
  if (value?.kind === "group" && filled(value.group)) return { kind: "group", group: value.group };
  if (value?.kind === "project" && filled(value.project)) return { kind: "project", project: value.project };
  return null;
}

export function readRuleSets(raw: string | null): RuleSet[] {
  let saved: unknown = null;
  try {
    saved = JSON.parse(raw ?? "null");
  } catch {
    return [];
  }
  const sets: RuleSet[] = [];
  for (const entry of Array.isArray(saved) ? saved : []) {
    const source = readSource(entry?.source ?? null);
    const scope = readScope(entry?.scope ?? null);
    if (!source || !scope || !filled(entry.id) || !filled(entry.name)) continue;
    if (sets.some(({ id }) => id === entry.id)) continue;
    const files = typeof entry.files === "string" ? entry.files : "";
    sets.push({ id: entry.id, name: entry.name, source, scope, files });
  }
  return sets;
}

export function setsFor(sets: RuleSet[], project: string, groups: string[]): RuleSet[] {
  return [
    ...sets.filter(({ scope }) => scope.kind === "all"),
    ...sets.filter(({ scope }) => scope.kind === "group" && groups.includes(scope.group)),
    ...sets.filter(({ scope }) => scope.kind === "project" && scope.project === project),
  ];
}

export function rulesFor(
  sets: RuleSet[],
  project: string,
  groups: string[],
  { rulesOff, rules }: ProjectReview,
  typedName: string,
): RuleInput[] {
  const on = setsFor(sets, project, groups).filter(({ id }) => !rulesOff.includes(id));
  const inputs = on.map(({ id, name, files, source }): RuleInput => ({ id, name, files, source }));
  if (rules.trim()) inputs.push({ id: "project", name: typedName, files: "", source: { kind: "text", text: rules } });
  return inputs;
}

export function setupOf({ provider, model, reasoning }: AiRequest, rules: RuleInput[]): string {
  let hash = 5381;
  for (const char of JSON.stringify([provider, model, reasoning, rules]))
    hash = (Math.imul(hash, 33) ^ char.codePointAt(0)!) >>> 0;
  return hash.toString(36);
}

export function silence(rules: string, line: string): string {
  if (rules.split("\n").includes(line)) return rules;
  return [rules.trimEnd(), line].filter(Boolean).join("\n");
}

export const unsilence = (rules: string, line: string) =>
  rules
    .split("\n")
    .filter((item) => item !== line)
    .join("\n");
