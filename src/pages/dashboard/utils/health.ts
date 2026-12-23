import { stashAge } from "@/core/git/stale-stashes";
import type { RepositoryStatus } from "@/core/types/git.types";
import type { HealthAction, HealthReason, RowActions } from "../types/dashboard.types";

const week = 7 * 86400;
const unshallow = "git fetch --unshallow";

export const nextStep = (reasons: HealthReason[]) =>
  reasons.find(({ action, tone }) => action && tone !== "info") ??
  reasons.find(({ action }) => action?.kind === "fetch") ??
  null;

export function runHealthAction(path: string, action: HealthAction, actions: RowActions) {
  if (action.kind === "open") actions.onOpen(path);
  else if (action.kind === "fetch") actions.onFetch([path]);
  else if (action.kind === "pull") actions.onPull([path]);
  else if (action.kind === "unshallow") actions.onCopyCommand(unshallow);
  else actions.onShow(path, action);
}

export const reasonText = (
  { id, values }: HealthReason,
  t: (key: string, values?: Record<string, string | number>) => string,
) =>
  id === "operation"
    ? t("dashboard.why.operation", {
        operation: t(`dashboard.stopped.${values.operation === "cherry-pick" ? "cherryPick" : values.operation}`),
      })
    : t(`dashboard.why.${id}`, values);

export function healthOf({
  status,
  fetchError,
  stale,
  now,
}: {
  status: RepositoryStatus | null;
  fetchError: string | null;
  stale: { createdAt: number }[];
  now: number;
}): HealthReason[] {
  if (!status || status.problem || status.bare) return [];
  const { branch, head, upstream, upstreamGone, ahead, behind, conflicts, operation, lastFetch, shallow } = status;
  const reasons: HealthReason[] = [];
  const add = (id: HealthReason["id"], tone: HealthReason["tone"], action: HealthReason["action"], values = {}) =>
    reasons.push({ id, tone, action, values });
  const fetch = { kind: "fetch" } as const;
  if (conflicts) add("conflict", "error", { kind: "open" }, { count: conflicts });
  if (operation) add("operation", "warning", { kind: "open" }, { operation });
  if (fetchError || lastFetch?.failed) add("fetchFailed", "warning", fetch);
  else if (upstream && !lastFetch) add("neverFetched", "info", fetch);
  else if (upstream && lastFetch && now / 1000 - lastFetch.at >= week)
    add("staleFetch", "info", fetch, { count: Math.floor((now / 1000 - lastFetch.at) / 86400) });
  if (shallow) add("shallow", "info", { kind: "unshallow" });
  if (head && branch && !upstream) add("noUpstream", "info", { kind: "upstream", branch }, { branch });
  else if (upstream && upstreamGone) add("upstreamGone", "warning", fetch, { upstream });
  else if (upstream && branch && ahead && behind)
    add(
      "diverged",
      "warning",
      { kind: "compare", base: `refs/heads/${branch}`, compare: `refs/remotes/${upstream}` },
      { ahead, behind, upstream },
    );
  else if (upstream && behind)
    add("behind", "warning", conflicts || operation ? null : { kind: "pull" }, { count: behind, upstream });
  else if (upstream && ahead) add("ahead", "info", { kind: "open" }, { count: ahead, upstream });
  if (stale.length)
    add("stashes", "info", { kind: "stashes" }, { count: stale.length, days: stashAge(stale[0].createdAt, now) });
  return reasons;
}
