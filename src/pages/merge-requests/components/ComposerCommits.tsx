import { useState } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { Comparison } from "../types/compose.types";
import type { MergeRequestCommit } from "../types/merge-requests.types";

const pageSize = 100;

function Commits({ title, commits }: { title: string; commits: MergeRequestCommit[] }) {
  const { t, locale } = useI18n();
  const [shown, setShown] = useState(pageSize);
  return (
    <section className="merge-request-commits">
      <h3>{title}</h3>
      <ul>
        {commits.slice(0, shown).map((commit) => (
          <li key={commit.id}>
            <code title={commit.id}>{commit.id.slice(0, 8)}</code>
            <span title={commit.title}>{commit.title}</span>
            <small>{commit.author_name}</small>
            <small>{formatRelativeTime(Date.parse(commit.created_at), locale)}</small>
          </li>
        ))}
      </ul>
      {commits.length > shown && (
        <button type="button" onClick={() => setShown((current) => current + pageSize)}>
          {t("mergeRequests.compose.showMore", { shown, count: commits.length })}
        </button>
      )}
    </section>
  );
}

export default function ComposerCommits({
  comparison,
  targetBranch,
}: {
  comparison: Comparison;
  targetBranch: string;
}) {
  const { t } = useI18n();
  const { commits, targetOnly } = comparison;
  return (
    <div className="merge-request-overview">
      <Commits title={t("mergeRequests.compose.commitsToMerge", { count: commits.length })} commits={commits} />
      {targetOnly.length > 0 && (
        <Commits
          title={t("mergeRequests.compose.commitsOnTarget", { count: targetOnly.length, target: targetBranch })}
          commits={targetOnly}
        />
      )}
    </div>
  );
}
