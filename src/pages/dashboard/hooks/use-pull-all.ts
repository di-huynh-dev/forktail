import { useEffect, useRef, useState } from "react";
import { runLimited } from "@/core/utils/run-limited";
import type { PullCandidate, PullItem, PullResult, PullState } from "../types/dashboard.types";
import { pullPlan } from "../utils/pull-plan";

const parallelPulls = 4;

export function usePullAll({
  count,
  check,
  pull,
}: {
  count: number;
  check: (onProgress: (done: number, total: number) => void) => Promise<PullCandidate[]>;
  pull: (item: PullItem) => Promise<string | null>;
}) {
  const [state, setState] = useState<PullState>({ step: "checking", done: 0, total: count });
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const start = useRef(check);
  useEffect(() => {
    let open = true;
    void start
      .current((done, total) => {
        if (open) setState({ step: "checking", done, total });
      })
      .then((candidates) => {
        if (!open) return;
        const plan = pullPlan(candidates);
        setChosen(new Set(plan.ready.map(({ path }) => path)));
        setState({ step: "review", plan });
      });
    return () => {
      open = false;
    };
  }, []);

  const choose = (path: string, value: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (value) next.add(path);
      else next.delete(path);
      return next;
    });

  async function confirm() {
    if (state.step !== "review") return;
    const { plan } = state;
    const items = plan.ready.filter(({ path }) => chosen.has(path));
    const results = new Map<string, PullResult>();
    const progress = () => setState({ step: "pulling", plan, done: results.size, total: items.length });
    progress();
    const clones = [...new Set(items.map(({ shared }) => shared))];
    await runLimited(clones, parallelPulls, async (clone) => {
      for (const item of items.filter(({ shared }) => shared === clone)) {
        results.set(item.path, { ...item, error: await pull(item) });
        progress();
      }
    });
    setState({ step: "done", plan, results: items.flatMap(({ path }) => results.get(path) ?? []) });
  }

  return { state, chosen, choose, confirm };
}
