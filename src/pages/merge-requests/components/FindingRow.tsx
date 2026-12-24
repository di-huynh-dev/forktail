import { useRef, useState } from "react";
import Markdown from "@/core/components/markdown/Markdown";
import { useI18n } from "@/core/i18n/i18n";
import { parseMarkdown } from "@/core/utils/markdown";
import type { Mark, Row } from "../types/review.types";
import { canSend, placeOf } from "../utils/review-rows";

const commitPage = 20;

export type RowActions = {
  onShowCode: (path: string, line: number, from: HTMLElement) => void;
  onMark: (row: Row, change: Partial<Omit<Mark, "finding">>) => void;
  onSilence: (row: Row) => void;
};

function leaveRow(button: HTMLElement, onlyThis: boolean) {
  const row = button.closest("li");
  const next = onlyThis && (row?.nextElementSibling ?? row?.previousElementSibling);
  const target = next && next.querySelector<HTMLElement>("input:enabled, button");
  (target || row?.closest<HTMLElement>(".review"))?.focus();
}

export default function FindingRow({
  row,
  picked,
  reviewedAgain,
  onPick,
  onShowCode,
  onMark,
  onSilence,
}: RowActions & {
  row: Row;
  picked: boolean;
  reviewedAgain: boolean;
  onPick: () => void;
}) {
  const { t } = useI18n();
  const { finding, text, edited, old } = row;
  const { level, path, line, code } = finding;
  const commits = finding.source === "machine" ? finding.commits : [];
  const [shown, setShown] = useState(commitPage);
  const [draft, setDraft] = useState<string | null>(null);
  const actions = useRef<HTMLDivElement>(null);
  const editing = draft !== null;
  const place = placeOf(finding);
  const name = place ?? t("mergeRequests.review.check.commits");
  const rule = finding.source === "ai" ? [finding.rule, finding.set].filter(Boolean).join(", ") : "";
  const said =
    finding.source === "ai"
      ? finding.comment
      : t(`mergeRequests.review.text.${finding.check}`, { count: commits.length });
  const notes = [
    old && reviewedAgain && "mergeRequests.review.notAgain",
    row.talked && "mergeRequests.review.talked",
    row.state === "unsure" && "mergeRequests.review.unsure",
  ].filter((note) => typeof note === "string");
  const stopEditing = () => {
    actions.current?.querySelector("button")?.focus();
    setDraft(null);
  };
  return (
    <li className="review-finding">
      <input
        type="checkbox"
        className="review-finding-pick"
        aria-label={t("mergeRequests.review.pick", { place: name })}
        title={old ? t("mergeRequests.review.pickOld") : undefined}
        disabled={!canSend(row)}
        checked={picked}
        onChange={onPick}
      />
      <div>
        <p className="review-finding-head">
          {place !== null && <code>{place}</code>}
          <strong data-level={level}>{t(`mergeRequests.review.level.${level}`)}</strong>
          <span>
            {finding.source === "machine"
              ? t("mergeRequests.review.machineCheck", { check: t(`mergeRequests.review.check.${finding.check}`) })
              : rule
                ? t("mergeRequests.review.aiRule", { rule })
                : t("mergeRequests.review.ai.label")}
          </span>
          {notes.map((note) => (
            <span key={note} className="review-finding-note">
              {t(note)}
            </span>
          ))}
        </p>
        {code && <code className="review-finding-code">{code}</code>}
        {editing ? (
          <textarea
            autoFocus
            rows={3}
            value={draft}
            aria-label={t("mergeRequests.review.editNamed", { place: name })}
            onChange={({ target: { value } }) => {
              setDraft(value);
              onMark(row, { text: value.trim() ? value : null });
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape" && !(event.key === "Enter" && (event.metaKey || event.ctrlKey))) return;
              event.preventDefault();
              event.stopPropagation();
              stopEditing();
            }}
          />
        ) : (
          <div className="merge-request-markdown">
            <Markdown blocks={parseMarkdown(edited ? text : said)} />
          </div>
        )}
        {!edited && !editing && commits.length > 0 && (
          <ul className="review-finding-commits">
            {commits.slice(0, shown).map(({ id, title }) => (
              <li key={id}>
                <code title={id}>{id.slice(0, 8)}</code> <span>{title}</span>
              </li>
            ))}
          </ul>
        )}
        {!edited && !editing && commits.length > shown && (
          <button type="button" onClick={() => setShown((current) => current + commitPage)}>
            {t("mergeRequests.compose.showMore", { shown, count: commits.length })}
          </button>
        )}
        <div ref={actions} className="review-finding-actions">
          {editing ? (
            <button type="button" onClick={stopEditing}>
              {t("mergeRequests.review.editDone")}
            </button>
          ) : (
            <button
              type="button"
              aria-label={t("mergeRequests.review.editNamed", { place: name })}
              onClick={() => setDraft(text)}
            >
              {t("common.edit")}
            </button>
          )}
          {edited && (
            <button
              type="button"
              onClick={() => {
                stopEditing();
                onMark(row, { text: null });
              }}
            >
              {t("mergeRequests.review.editReset")}
            </button>
          )}
          {row.state === "unsure" && (
            <button type="button" onClick={() => onMark(row, { sent: "no" })}>
              {t("mergeRequests.review.notArrived")}
            </button>
          )}
          {path !== null && line !== null && !old && (
            <button
              type="button"
              aria-label={t("mergeRequests.review.showCodeAt", { place: name })}
              onClick={(event) => onShowCode(path, line, event.currentTarget)}
            >
              {t("mergeRequests.review.showCode")}
            </button>
          )}
          <button
            type="button"
            aria-label={t("mergeRequests.review.skipNamed", { place: name })}
            onClick={(event) => {
              leaveRow(event.currentTarget, true);
              onMark(row, { skipped: true });
            }}
          >
            {t("mergeRequests.review.skip")}
          </button>
          <button
            type="button"
            aria-label={t("mergeRequests.review.silenceNamed", { place: name })}
            onClick={(event) => {
              leaveRow(event.currentTarget, finding.source === "ai");
              onSilence(row);
            }}
          >
            {t("mergeRequests.review.silence")}
          </button>
        </div>
      </div>
    </li>
  );
}
