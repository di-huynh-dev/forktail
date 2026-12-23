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
    const { count, complete } = counts[entry];
    return complete ? count : `${count || ""}…`;
  };
  return (
    <div className="dashboard-filters" role="group" aria-label={t("dashboard.filters")}>
      {dashboardFilters.map((entry) => (
        <button key={entry} type="button" aria-pressed={filter === entry} onClick={() => onFilter(entry)}>
          {t(`dashboard.filter.${entry}`)} <span>{number(entry)}</span>
        </button>
      ))}
    </div>
  );
}
