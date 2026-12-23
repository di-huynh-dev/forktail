import type { AttentionReason, AttentionRow, DashboardFilter, FilterCount } from "../types/dashboard.types";

const order: AttentionReason[] = [
  "unreadable",
  "conflict",
  "operation",
  "fetch",
  "diverged",
  "uncommitted",
  "behind",
  "pipeline",
  "review",
];

export function reasonsOf({ status, failed, reviews, fetchFailed }: AttentionRow): AttentionReason[] {
  const found: Record<AttentionReason, boolean> = {
    unreadable: !!status?.problem,
    conflict: !!status?.conflicts,
    operation: !!status?.operation,
    fetch: !!fetchFailed,
    diverged: !!status?.ahead && !!status.behind,
    uncommitted: !!status?.changes,
    behind: !!status?.behind,
    pipeline: !!failed,
    review: !!reviews,
  };
  return order.filter((reason) => found[reason]);
}

const matches: Record<DashboardFilter, (reasons: AttentionReason[]) => boolean> = {
  all: () => true,
  attention: (reasons) => reasons.length > 0,
  uncommitted: (reasons) => reasons.includes("uncommitted"),
  behind: (reasons) => reasons.includes("behind"),
  pipelines: (reasons) => reasons.includes("pipeline"),
  review: (reasons) => reasons.includes("review"),
};
export const dashboardFilters = Object.keys(matches) as DashboardFilter[];

export const matchesFilter = (row: AttentionRow, filter: DashboardFilter) => matches[filter](reasonsOf(row));

const read: Record<DashboardFilter, (row: AttentionRow) => boolean> = {
  all: () => true,
  attention: ({ status, failed, reviews }) => !!status && failed !== null && reviews !== null,
  uncommitted: ({ status }) => !!status,
  behind: ({ status }) => !!status,
  pipelines: ({ failed }) => failed !== null,
  review: ({ reviews }) => reviews !== null,
};
const isUnknown = ({ unknown = [] }: AttentionRow, filter: DashboardFilter) =>
  filter === "attention" ? unknown.length > 0 : unknown.some((source) => source === filter);
export const countRows = (rows: AttentionRow[], filter: DashboardFilter): FilterCount => ({
  count: rows.filter((row) => matchesFilter(row, filter)).length,
  complete: rows.every(read[filter]),
  unknown: rows.filter((row) => !matchesFilter(row, filter) && isUnknown(row, filter)).length,
});

const urgency = (row: AttentionRow) => {
  const [worst] = reasonsOf(row);
  return worst ? order.indexOf(worst) : order.length;
};
export const byUrgency = <Row extends AttentionRow>(rows: Row[]) => [...rows].sort((a, b) => urgency(a) - urgency(b));
