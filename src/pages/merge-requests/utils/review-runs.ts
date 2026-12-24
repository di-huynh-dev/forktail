import type { AiFinding, ReviewEvent, ReviewPart, ReviewPlan, ReviewRun } from "../types/review.types";
import { levels } from "./findings";
import { pairUp } from "./review-rows";

export function begin({ parts, ...plan }: ReviewPlan, before: AiFinding[] = []): ReviewRun {
  return {
    ...plan,
    parts: parts.map((files) => ({ files, state: "waiting", reason: null, rejected: [] })),
    found: before.map((finding) => ({ part: -1, old: true, finding })),
    count: 0,
    running: true,
    stopped: false,
    error: null,
    at: null,
  };
}

function withFindings(run: ReviewRun, part: number, findings: Omit<AiFinding, "id" | "source" | "head">[]) {
  const fresh = findings.map(({ path, line, code, set, rule, level, comment }, index): AiFinding => ({
    id: `ai:${run.id}:${run.count + index}`,
    source: "ai",
    level,
    path,
    line,
    code,
    set,
    rule,
    comment,
    head: run.head,
  }));
  const old = run.found.filter((entry) => entry.old).map(({ finding }) => finding);
  const again = pairUp(old, fresh);
  const placed = new Set(again.values());
  return {
    ...run,
    found: [
      ...run.found.map((entry) => {
        const finding = again.get(entry.finding);
        return finding ? { part, old: false, finding: { ...finding, id: entry.finding.id } } : entry;
      }),
      ...fresh.filter((finding) => !placed.has(finding)).map((finding) => ({ part, old: false, finding })),
    ],
    count: run.count + fresh.length,
  };
}

export function applyEvent(run: ReviewRun, event: ReviewEvent): ReviewRun {
  const change = (value: Partial<ReviewPart>) =>
    run.parts.map((part, index) => (index === event.part ? { ...part, ...value } : part));
  switch (event.kind) {
    case "started":
      return {
        ...run,
        parts: change({ state: "running", reason: null, rejected: [] }),
        found: run.found.map((entry) => (entry.part === event.part ? { ...entry, old: true } : entry)),
      };
    case "findings":
      return withFindings(run, event.part, event.findings);
    case "done":
      return { ...run, parts: change({ state: "done", rejected: event.rejected }) };
    case "failed":
      return { ...run, parts: change({ state: "failed", reason: event.reason, rejected: event.rejected }) };
  }
}

export function settle(run: ReviewRun): ReviewRun {
  const partOf = new Map(run.parts.flatMap(({ files }, index) => files.map((file) => [file, index] as const)));
  const found = run.found
    .map((entry) => ({ ...entry, part: partOf.get(entry.finding.path ?? "") ?? entry.part }))
    .filter(({ old, part }) => !old || run.parts[part]?.state !== "done")
    .sort((a, b) => a.part - b.part);
  return {
    ...run,
    parts: run.parts.map((part) => (part.state === "running" ? { ...part, state: "waiting" } : part)),
    found: levels.flatMap((level) => found.filter(({ finding }) => finding.level === level)),
    running: false,
  };
}

export const findingsOf = ({ found }: ReviewRun): AiFinding[] => found.map(({ finding }) => finding);

export function progressOf({ parts }: ReviewRun) {
  const count = (state: ReviewPart["state"]) => parts.filter((part) => part.state === state).length;
  return { done: count("done"), failed: count("failed"), total: parts.length };
}

type RunnerApi = {
  run: (args: { id: string; parts: number[] | null }, onEvent: (event: ReviewEvent) => void) => Promise<void>;
  cancel: (id: string) => void;
};
type RunStore = { get: (key: string) => ReviewRun | null; set: (key: string, run: ReviewRun) => void };

export function createRuns(api: RunnerApi, kept: RunStore, now: () => number) {
  let runs: Record<string, ReviewRun> = {};
  const listeners = new Set<() => void>();
  const get = (key: string): ReviewRun | null => runs[key] ?? kept.get(key);
  const change = (next: Record<string, ReviewRun>) => {
    runs = next;
    listeners.forEach((listener) => listener());
  };
  const send = (key: string, first: ReviewRun, parts: number[] | null, onEnd: (run: ReviewRun) => void) => {
    change({ ...runs, [key]: first });
    const mine = () => (runs[key]?.id === first.id ? runs[key] : null);
    const end = (error: string | null) => {
      const run = mine();
      if (!run) return;
      const ended = { ...settle(run), error: run.stopped ? null : error, at: now() };
      const { [key]: _, ...others } = runs;
      kept.set(key, ended);
      change(others);
      if (!ended.stopped) onEnd(ended);
    };
    const onEvent = (event: ReviewEvent) => {
      const run = mine();
      if (run) change({ ...runs, [key]: applyEvent(run, event) });
    };
    api.run({ id: first.id, parts }, onEvent).then(
      () => end(null),
      (error) => end(String(error)),
    );
  };
  return {
    get,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start(key: string, plan: ReviewPlan, before: AiFinding[], onEnd: (run: ReviewRun) => void) {
      if (!runs[key]) send(key, begin(plan, before), null, onEnd);
    },
    again(key: string, onEnd: (run: ReviewRun) => void) {
      const run = get(key);
      if (!run?.id || run.running) return;
      const parts = run.parts.flatMap(({ state }, index) => (state === "done" ? [] : [index]));
      if (parts.length) send(key, { ...run, running: true, stopped: false, error: null }, parts, onEnd);
    },
    stop(key: string) {
      const run = runs[key];
      if (!run || run.stopped) return;
      change({ ...runs, [key]: { ...run, stopped: true } });
      api.cancel(run.id);
    },
  };
}
