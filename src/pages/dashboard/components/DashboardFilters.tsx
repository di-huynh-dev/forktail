import { useI18n } from "@/core/i18n/i18n";
import type { DashboardFilter, DashboardSources, FilterCount } from "../types/dashboard.types";
import { dashboardFilters } from "../utils/attention";

export default function DashboardFilters({
  counts,
  connected,
  filter,
  onFilter,
}: {
  counts: Record<DashboardFilter, FilterCount>;
  connected: DashboardSources;
  filter: DashboardFilter;
  onFilter: (filter: DashboardFilter) => void;
}) {
  const { t } = useI18n();
  const number = (entry: DashboardFilter) => {
    if ((entry === "pipelines" || entry === "review") && !connected[entry]) return "–";
    const { count, complete, unknown } = counts[entry];
    if (!complete) return `${count || ""}…`;
    return unknown && entry !== "attention" ? `${count || ""}?` : count;
  };
  return (
    <div className="dashboard-filters" role="group" aria-label={t("dashboard.filters")}>
      {dashboardFilters.map((entry) => (
        <button key={entry} type="button" aria-pressed={filter === entry} onClick={() => onFilter(entry)}>
          {t(`dashboard.filter.${entry}`)}{" "}
          <span title={counts[entry].unknown ? t("dashboard.unread", { count: counts[entry].unknown }) : undefined}>
            {number(entry)}
          </span>
        </button>
      ))}
    </div>
  );
}
