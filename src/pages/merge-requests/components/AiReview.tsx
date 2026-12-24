import { useState, type ReactNode } from "react";
import Skeleton from "@/core/components/feedback/Skeleton";
import { DisclosureSummary } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { Level, MachineReport, Mark, Row, SendLock } from "../types/review.types";
import { countByLevel, levels } from "../utils/findings";
import { canPick, canSend } from "../utils/review-rows";
import FindingRow, { type RowActions } from "./FindingRow";
import HandledFindings from "./HandledFindings";
import "./MergeRequestReview.css";
import "./AiReview.css";

const pageSize = 200;

export default function AiReview({
  report,
  error,
  rows,
  gone,
  checksOn,
  rules,
  ai,
  reviewedAgain,
  lock,
  onRetry,
  onForget,
  onSend,
  ...actions
}: RowActions & {
  report: MachineReport | null;
  error: string | null;
  rows: Row[];
  gone: Mark[];
  checksOn: boolean;
  rules: ReactNode;
  ai: ReactNode;
  reviewedAgain: boolean;
  lock: SendLock | null;
  onRetry: () => void;
  onForget: (mark: Mark) => void;
  onSend: (rows: Row[]) => void;
}) {
  const { t, message } = useI18n();
  const [level, setLevel] = useState<"all" | Level>("all");
  const [shown, setShown] = useState(pageSize);
  const [picked, setPicked] = useState<string[]>([]);
  if (error !== null)
    return (
      <div className="merge-request-failed" role="alert">
        <span>{message(error.replace(/^Error: /, ""))}</span>
        <button type="button" onClick={onRetry}>
          {t("common.retry")}
        </button>
      </div>
    );
  if (!report) return <Skeleton rows={6} label={t("mergeRequests.readingChanges")} />;
  if (!report.files && !rows.length) return <p className="merge-request-empty">{t("mergeRequests.noFiles")}</p>;
  const open = rows.filter(({ state }) => state === "open" || state === "unsure");
  const handled = rows.filter((row) => !open.includes(row));
  const counts = countByLevel(open.map(({ finding }) => finding));
  const wanted = level === "all" ? open : open.filter(({ finding }) => finding.level === level);
  const machine = rows.filter(({ finding }) => finding.source === "machine").length;
  const chosen = open.filter((row) => canSend(row) && picked.includes(row.finding.id));
  const musts = open.filter((row) => row.finding.level === "must" && canPick(row)).map(({ finding }) => finding.id);
  const ready = chosen.length > 0 && !lock;
  return (
    <div className="review" tabIndex={-1}>
      {rules}
      <p className="merge-request-muted" role="status">
        {!checksOn
          ? t("mergeRequests.review.allOff")
          : machine
            ? t("mergeRequests.review.machine", { count: machine })
            : t("mergeRequests.review.clean", { count: report.files - report.unread.length })}
      </p>
      {report.unread.length > 0 && (
        <details>
          <DisclosureSummary>{t("mergeRequests.review.unread", { count: report.unread.length })}</DisclosureSummary>
          <ul className="review-unread">
            {report.unread.map((path) => (
              <li key={path}>
                <code>{path}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
      {ai}
      {open.length > 0 && (
        <>
          <div className="review-toolbar">
            <div className="merge-request-filters" role="group" aria-label={t("mergeRequests.review.levels")}>
              {(["all", ...levels] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={item === level}
                  onClick={() => {
                    setLevel(item);
                    setShown(pageSize);
                  }}
                >
                  {t(`mergeRequests.review.level.${item}`)} <span>{counts[item]}</span>
                </button>
              ))}
            </div>
            {chosen.length > 0 ? (
              <button type="button" onClick={() => setPicked([])}>
                {t("mergeRequests.review.pickNone")}
              </button>
            ) : (
              musts.length > 0 && (
                <button type="button" onClick={() => setPicked(musts)}>
                  {t("mergeRequests.review.pickMust", { count: musts.length })}
                </button>
              )
            )}
          </div>
          {wanted.length > 0 ? (
            <ul className="review-findings" aria-label={t("mergeRequests.view.review")}>
              {wanted.slice(0, shown).map((row) => (
                <FindingRow
                  key={row.finding.id}
                  row={row}
                  picked={chosen.includes(row)}
                  reviewedAgain={reviewedAgain}
                  onPick={() =>
                    setPicked((current) =>
                      current.includes(row.finding.id)
                        ? current.filter((id) => id !== row.finding.id)
                        : [...current, row.finding.id],
                    )
                  }
                  {...actions}
                />
              ))}
            </ul>
          ) : (
            <p className="merge-request-muted">{t("mergeRequests.review.noLevel")}</p>
          )}
          {wanted.length > shown && (
            <button type="button" onClick={() => setShown((current) => current + pageSize)}>
              {t("mergeRequests.compose.showMore", { shown, count: wanted.length })}
            </button>
          )}
        </>
      )}
      <HandledFindings
        rows={handled}
        gone={gone}
        onRestore={(row) => actions.onMark(row, { skipped: false })}
        onForget={onForget}
      />
      {open.length > 0 && (
        <div className="review-send">
          <p role="status">
            {lock ? t(`mergeRequests.review.lock.${lock}`) : t("mergeRequests.review.chosen", { count: chosen.length })}
          </p>
          <button
            type="button"
            className="primary"
            aria-disabled={!ready}
            title={!lock && !chosen.length ? t("mergeRequests.review.chooseFirst") : undefined}
            onClick={() => ready && onSend(chosen)}
          >
            {chosen.length
              ? t("mergeRequests.review.sendCount", { count: chosen.length })
              : t("mergeRequests.review.sendNone")}
          </button>
        </div>
      )}
    </div>
  );
}
