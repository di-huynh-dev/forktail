import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { Category, SecurityReport, Severity } from "../types/security.types";
import { areaCoverage, areasOf, openCount, severities, uncheckedAreas } from "../utils/report";

export function SecuritySummary({
  report,
  onPick,
}: {
  report: SecurityReport;
  onPick: (category: Category, severity: Severity) => void;
}) {
  const { t } = useI18n();
  const open = openCount(report);
  const unchecked = uncheckedAreas(report);
  return (
    <section className="security-section" aria-labelledby="security-summary-title">
      <h3 id="security-summary-title">
        {open ? t("security.openIssues", { count: open }) : t("security.noOpenIssues")}
      </h3>
      {unchecked.length > 0 && (
        <p className="security-warning">
          <Icon name="triangle-alert" size={14} />
          <span>
            {t("security.unchecked", { areas: unchecked.map((area) => t(`security.area.${area}`)).join(", ") })}
          </span>
        </p>
      )}
      <div className="security-table-scroll">
        <table className="security-table">
          <thead>
            <tr>
              <th scope="col">{t("security.area")}</th>
              {severities.map((severity) => (
                <th key={severity} scope="col" className="is-number">
                  {t(`security.severity.${severity}`)}
                </th>
              ))}
              <th scope="col">{t("security.coverage")}</th>
            </tr>
          </thead>
          <tbody>
            {areasOf(report).map((area) => {
              const counts = report.summary[area];
              const name = t(`security.area.${area}`);
              return (
                <tr key={area}>
                  <th scope="row">{name}</th>
                  {severities.map((severity) => (
                    <td key={severity} className="is-number">
                      {!counts ? (
                        <span className="security-muted" aria-label={t("security.state.not_scanned")}>
                          –
                        </span>
                      ) : counts[severity] ? (
                        <button
                          type="button"
                          className="security-count"
                          data-severity={severity}
                          aria-label={t("security.showIssues", {
                            count: counts[severity],
                            severity: t(`security.severity.${severity}`),
                            area: name,
                          })}
                          onClick={() => onPick(area, severity)}
                        >
                          {counts[severity]}
                        </button>
                      ) : (
                        <span className="security-muted">0</span>
                      )}
                    </td>
                  ))}
                  <td>{t(`security.state.${areaCoverage(report, area)}`)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
