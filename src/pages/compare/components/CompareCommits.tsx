import { useState } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { ComparedCommit } from "../types/compare.types";

const pageSize = 100;

export function CompareCommits({ title, commits, total }: { title: string; commits: ComparedCommit[]; total: number }) {
  const { t, locale } = useI18n();
  const [shown, setShown] = useState(pageSize);
  return (
    <section className="compare-commits">
      <h3>{title}</h3>
      <ul>
        {commits.slice(0, shown).map(({ id, subject, author, timestamp }) => (
          <li key={id}>
            <code title={id}>{id.slice(0, 8)}</code>
            <span title={subject}>{subject}</span>
            <small>{author}</small>
            <small>{timestamp > 0 ? formatRelativeTime(timestamp * 1000, locale) : "–"}</small>
          </li>
        ))}
      </ul>
      {commits.length > shown ? (
        <button type="button" onClick={() => setShown((current) => current + pageSize)}>
          {t("mergeRequests.compose.showMore", { shown, count: commits.length })}
        </button>
      ) : (
        total > commits.length && <p>{t("compare.moreCommits", { shown: commits.length, count: total })}</p>
      )}
    </section>
  );
}
