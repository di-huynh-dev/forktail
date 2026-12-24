import { readRecord } from "@/core/preferences/stored-value";
import type { AiFinding, Finding, Mark, ReviewPart, ReviewRun, SavedReview } from "../types/review.types";
import { isCheckId, levels } from "./findings";

export type Results = Record<string, SavedReview>;

const requestLimit = 50;
export const totalLimit = 1_500_000;

type Loose<T> = Partial<Record<keyof T, unknown>> | null | undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) => (typeof value === "number" ? value : 0);
const textOrNull = (value: unknown) => value === null || typeof value === "string";

function isFinding(value: unknown): value is Finding {
  const finding = value as Loose<Finding & { check: unknown; commits: unknown; comment: unknown; head: unknown }>;
  if (!finding || typeof finding !== "object") return false;
  const { id, level, path, line, code, source } = finding;
  const known = typeof id === "string" && levels.some((item) => item === level) && typeof code === "string";
  if (!known || !textOrNull(path) || !(line === null || typeof line === "number")) return false;
  if (source === "machine") return isCheckId(finding.check) && Array.isArray(finding.commits);
  const { set, rule, comment, head } = finding as NonNullable<Loose<AiFinding>>;
  return source === "ai" && [set, comment, head].every((item) => typeof item === "string") && textOrNull(rule);
}

function readMark(value: unknown): Mark[] {
  const mark = value as Loose<Mark>;
  if (!mark || !isFinding(mark.finding)) return [];
  const { finding, sent } = mark;
  return [
    {
      finding,
      text: typeof mark.text === "string" ? mark.text : null,
      skipped: mark.skipped === true,
      sent: sent === "yes" || sent === "unsure" ? sent : "no",
    },
  ];
}

function readPart(value: unknown): ReviewPart[] {
  const part = value as Loose<ReviewPart>;
  if (!part || !Array.isArray(part.files)) return [];
  const state = part.state === "done" || part.state === "failed" ? part.state : "waiting";
  const rejected = list(part.rejected).filter((item) => typeof (item as Loose<{ text: 0 }>)?.text === "string");
  return [
    {
      files: part.files.filter((file) => typeof file === "string"),
      state,
      reason: typeof part.reason === "string" ? part.reason : null,
      rejected: rejected as ReviewPart["rejected"],
    },
  ];
}

function readRun(value: unknown): ReviewRun | null {
  const run = value as Loose<ReviewRun>;
  const ai = run?.ai as Loose<ReviewRun["ai"]>;
  if (!run || typeof run.head !== "string" || !ai || !Array.isArray(run.parts) || !Array.isArray(run.found))
    return null;
  return {
    id: "",
    head: run.head,
    ai: {
      provider: text(ai.provider) as ReviewRun["ai"]["provider"],
      model: text(ai.model),
      reasoning: text(ai.reasoning),
    },
    setup: text(run.setup),
    parts: run.parts.flatMap(readPart),
    found: run.found.flatMap((entry: Loose<ReviewRun["found"][number]>) =>
      entry && isFinding(entry.finding) && entry.finding.source === "ai"
        ? [{ part: count(entry.part), old: entry.old === true, finding: entry.finding }]
        : [],
    ),
    count: count(run.count),
    running: false,
    stopped: run.stopped === true,
    error: typeof run.error === "string" ? run.error : null,
    at: typeof run.at === "number" ? run.at : null,
  };
}

export function readResults(raw: string | null): Results {
  return Object.fromEntries(
    readRecord(raw).flatMap(([key, value]) => {
      const saved = value as Loose<SavedReview>;
      if (!saved || typeof saved !== "object") return [];
      const entry = { at: count(saved.at), run: readRun(saved.run), marks: list(saved.marks).flatMap(readMark) };
      return entry.run || entry.marks.length ? [[key, entry]] : [];
    }),
  );
}

const lengthOf = (key: string, saved: SavedReview) => key.length + JSON.stringify(saved).length;

export const sizeOf = (all: Results) =>
  Object.entries(all).reduce((sum, [key, saved]) => sum + lengthOf(key, saved), 0);

export function keepResult(
  all: Results,
  key: string,
  change: Partial<Pick<SavedReview, "run" | "marks">>,
  now: number,
): Results {
  const { [key]: _, ...others } = all;
  const before: SavedReview | undefined = all[key];
  const saved: SavedReview = { ...(before ?? { run: null, marks: [] }), ...change, at: now };
  if (!saved.run && !saved.marks.length) return before ? others : all;
  let left = totalLimit - lengthOf(key, saved);
  const kept: [string, SavedReview][] = [];
  for (const [other, value] of Object.entries(others).reverse()) {
    left -= lengthOf(other, value);
    if (left < 0 || kept.length + 1 >= requestLimit) break;
    kept.push([other, value]);
  }
  return Object.fromEntries([...kept.reverse(), [key, saved]]);
}
