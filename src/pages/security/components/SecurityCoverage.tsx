import { useI18n } from "@/core/i18n/i18n";
import type { CoverageRow } from "../types/security.types";
import { coverageLabel, isGap } from "../utils/report";
import { CheckDetail } from "./CheckDetail";

export function SecurityCoverage({ rows }: { rows: CoverageRow[] }) {
  const { t } = useI18n();
  return (
    <section className="security-section" aria-labelledby="security-coverage-title">
      <h3 id="security-coverage-title">{t("security.coverageTitle")}</h3>
      <div className="security-table-scroll">
        <table className="security-table">
          <thead>
            <tr>
              <th scope="col">{t("security.area")}</th>
              <th scope="col">{t("security.fact.tool")}</th>
              <th scope="col">{t("security.coverage")}</th>
              <th scope="col">{t("security.detail")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <th scope="row">{t(`security.area.${row.category}`)}</th>
                <td>
                  {row.tool ?? "–"}
                  {row.scope && row.scope !== "project" && (
                    <>
                      {" "}
                      <code>{row.scope}</code>
                    </>
                  )}
                </td>
                <td className={isGap(row) ? "is-gap" : undefined}>{t(`security.state.${coverageLabel(row)}`)}</td>
                <td className="security-muted">{row.detail && <CheckDetail detail={row.detail} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
