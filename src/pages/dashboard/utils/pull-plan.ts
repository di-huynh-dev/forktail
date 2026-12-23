import type { PullCandidate, PullItem, PullPlan, PullSkipReason } from "../types/dashboard.types";

function skipReason({ status, busy, fetchError }: PullCandidate): PullSkipReason | null {
  if (!status) return "unreadable";
  if (status.problem) return status.problem;
  if (busy) return "busy";
  if (status.bare) return "bare";
  if (!status.head) return "empty";
  if (!status.branch) return "detached";
  if (status.conflicts) return "conflicts";
  if (status.operation) return "operation";
  if (!status.upstream) return "noUpstream";
  if (status.upstreamGone) return "upstreamDeleted";
  if (fetchError) return "fetchFailed";
  if (!status.behind) return null;
  if (status.ahead) return "diverged";
  if (status.changes > status.untracked) return "changes";
  return status.upstreamHead ? null : "unreadable";
}

export function pullPlan(candidates: PullCandidate[]): PullPlan {
  const plan: PullPlan = { ready: [], skipped: [], current: 0 };
  for (const candidate of candidates) {
    const { path, name, status, fetchError } = candidate;
    const reason = skipReason(candidate);
    const plain = reason === "missing" || reason === "notRepository";
    if (reason) plan.skipped.push({ path, name, reason, detail: plain ? null : (fetchError ?? status?.error ?? null) });
    else if (!status?.behind) plan.current += 1;
    else
      plan.ready.push({
        path,
        name,
        branch: status.branch,
        source: status.upstream,
        head: status.head,
        upstream: status.upstreamHead,
        shared: status.commonDir ?? path,
        commits: status.behind,
        untracked: status.untracked,
      } as PullItem);
  }
  return plan;
}
