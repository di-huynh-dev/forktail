import { DisclosureSummary } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { Mark, Row } from "../types/review.types";
import { placeOf } from "../utils/review-rows";

const pageSize = 200;

export default function HandledFindings({
  rows,
  gone,
  onRestore,
  onForget,
}: {
  rows: Row[];
  gone: Mark[];
  onRestore: (row: Row) => void;
  onForget: (mark: Mark) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {rows.length > 0 && (
        <details>
          <DisclosureSummary>{t("mergeRequests.review.handled", { count: rows.length })}</DisclosureSummary>
          <ul className="review-handled">
            {rows.slice(0, pageSize).map((row) => (
              <li key={row.finding.id}>
                <code>{placeOf(row.finding) ?? t("mergeRequests.review.check.commits")}</code>{" "}
                <strong>{t(`mergeRequests.review.state.${row.state}`)}</strong>
                <p>{row.text}</p>
                {row.state === "skipped" && (
                  <button type="button" onClick={() => onRestore(row)}>
                    {t("mergeRequests.review.restore")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {gone.length > 0 && (
        <details>
          <DisclosureSummary>{t("mergeRequests.review.gone", { count: gone.length })}</DisclosureSummary>
          <ul className="review-handled">
            {gone.map((mark) => (
              <li key={mark.finding.id}>
                <code>{placeOf(mark.finding) ?? t("mergeRequests.review.check.commits")}</code>
                <p>{mark.text}</p>
                <button type="button" onClick={() => onForget(mark)}>
                  {t("common.remove")}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
