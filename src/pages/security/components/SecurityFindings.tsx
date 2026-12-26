import { useState, type RefObject } from "react";
import { useI18n } from "@/core/i18n/i18n";
import type { Category, SecurityFinding, SecurityReport, Severity } from "../types/security.types";
import { areasOf, filterFindings, noFilter, severities, type IssueFilter } from "../utils/report";
import { FindingItem } from "./FindingItem";

const PAGE = 50;

export function SecurityFindings({
  report,
  filter,
  setFilter,
  heading,
  busy,
  onDecide,
  onReopen,
}: {
  report: SecurityReport;
  filter: IssueFilter;
  setFilter: (filter: IssueFilter) => void;
  heading: RefObject<HTMLHeadingElement | null>;
  busy: boolean;
  onDecide: (finding: SecurityFinding) => void;
  onReopen: (finding: SecurityFinding) => void;
}) {
  const { t } = useI18n();
  const [limit, setLimit] = useState(PAGE);
  if (!report.findings.length) return null;
  const found = filterFindings(report.findings, filter);
  const change = (values: Partial<IssueFilter>) => {
    setLimit(PAGE);
    setFilter({ ...filter, ...values });
  };
  const filtered = filter.query || filter.severity || filter.category || filter.step || filter.show !== "open";
  return (
    <section className="security-section" aria-labelledby="security-issues-title">
      <h3 id="security-issues-title" ref={heading} tabIndex={-1}>
        {t("security.issues")}
      </h3>
      <div className="security-filters" role="search" aria-label={t("security.filters")}>
        <input
          type="search"
          value={filter.query}
          placeholder={t("security.search")}
          aria-label={t("security.search")}
          onChange={(event) => change({ query: event.target.value })}
        />
        <select
          value={filter.severity}
          aria-label={t("security.severity")}
          onChange={(event) => change({ severity: event.target.value as Severity | "" })}
        >
          <option value="">{t("security.allSeverities")}</option>
          {severities.map((severity) => (
            <option key={severity} value={severity}>
              {t(`security.severity.${severity}`)}
            </option>
          ))}
        </select>
        <select
          value={filter.category}
          aria-label={t("security.area")}
          onChange={(event) => change({ category: event.target.value as Category | "" })}
        >
          <option value="">{t("security.allAreas")}</option>
          {areasOf(report).map((area) => (
            <option key={area} value={area}>
              {t(`security.area.${area}`)}
            </option>
          ))}
        </select>
        <select
          value={filter.show}
          aria-label={t("security.show")}
          onChange={(event) => change({ show: event.target.value as IssueFilter["show"] })}
        >
          {(["open", "set_aside", "all"] as const).map((show) => (
            <option key={show} value={show}>
              {t(`security.show.${show}`)}
            </option>
          ))}
        </select>
        <button type="button" disabled={!filtered} onClick={() => change(noFilter)}>
          {t("security.clearFilters")}
        </button>
      </div>
      <p className="security-muted" role="status">
        {t(filter.step ? "security.foundOfStep" : "security.found", { count: found.length })}
      </p>
      <ul className="security-findings">
        {found.slice(0, limit).map((finding) => (
          <FindingItem
            key={finding.id}
            finding={finding}
            busy={busy}
            onDecide={() => onDecide(finding)}
            onReopen={() => onReopen(finding)}
          />
        ))}
      </ul>
      {found.length > limit && (
        <button type="button" className="security-more" onClick={() => setLimit(limit + PAGE)}>
          {t("security.showMore", { count: Math.min(PAGE, found.length - limit) })}
        </button>
      )}
    </section>
  );
}
