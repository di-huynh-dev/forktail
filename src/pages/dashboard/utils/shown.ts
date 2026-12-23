import type {
  DashboardFilter,
  DashboardGroup,
  DashboardRow,
  DashboardView,
  FilterCount,
} from "../types/dashboard.types";
import { byUrgency, countRows, dashboardFilters, matchesFilter } from "./attention";

export const everyGroup = "all";
export const initialView: DashboardView = { filter: "all", search: "", group: everyGroup };

function inScope(groups: DashboardGroup[], { search, group }: DashboardView): DashboardGroup[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = ({ name, path, status }: DashboardRow) => {
    const text = `${name} ${path} ${status?.branch ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const chosen = groups.filter(({ id }) => id === group);
  return (chosen.length ? chosen : groups).map((entry) => ({ ...entry, rows: entry.rows.filter(matches) }));
}

export function shownGroups(groups: DashboardGroup[], view: DashboardView): DashboardGroup[] {
  const shown = inScope(groups, view)
    .map((entry) => ({ ...entry, rows: entry.rows.filter((row) => matchesFilter(row, view.filter)) }))
    .filter(({ rows }) => rows.length > 0);
  if (view.filter !== "attention" || !shown.length) return shown;
  return [{ id: null, name: null, rows: byUrgency(shown.flatMap(({ rows }) => rows)) }];
}

export const shownPaths = (groups: DashboardGroup[]) => groups.flatMap(({ rows }) => rows.map(({ path }) => path));

export function filterCounts(groups: DashboardGroup[], view: DashboardView): Record<DashboardFilter, FilterCount> {
  const rows = inScope(groups, view).flatMap((entry) => entry.rows);
  return Object.fromEntries(dashboardFilters.map((filter) => [filter, countRows(rows, filter)])) as Record<
    DashboardFilter,
    FilterCount
  >;
}
