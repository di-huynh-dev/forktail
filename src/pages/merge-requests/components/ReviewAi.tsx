import { DisclosureSummary } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { AiRequest } from "@/core/preferences/git-preferences";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { ReviewRun } from "../types/review.types";
import { aiName } from "../utils/ai-name";
import { progressOf } from "../utils/review-runs";

export default function ReviewAi({
  on,
  ai,
  ready,
  run,
  head,
  setup,
  onTurnOn,
  onSettings,
  onReview,
  onAgain,
  onStop,
}: {
  on: boolean;
  ai: AiRequest | null;
  ready: boolean;
  run: ReviewRun | null;
  head: string;
  setup: string | null;
  onTurnOn: () => void;
  onSettings: () => void;
  onReview: () => void;
  onAgain: () => void;
  onStop: () => void;
}) {
  const { t, message, locale } = useI18n();
  const label = t("mergeRequests.review.ai.label");
  if (run?.running) {
    const { done, total } = progressOf(run);
    const name = aiName(run.ai);
    return (
      <section className="review-ai" aria-label={label}>
        <p role="status">
          {run.stopped
            ? t("mergeRequests.review.ai.stopping")
            : total === 1
              ? t("mergeRequests.review.ai.runningOne", { ai: name })
              : t("mergeRequests.review.ai.running", { ai: name, done, total })}
        </p>
        <button type="button" aria-disabled={run.stopped} onClick={onStop}>
          {t("mergeRequests.review.ai.stop")}
        </button>
      </section>
    );
  }
  const rejected = run?.parts.flatMap((part) => part.rejected) ?? [];
  const failed = run?.parts.filter(({ state }) => state === "failed") ?? [];
  const { done, total } = run ? progressOf(run) : { done: 0, total: 0 };
  const count = run?.found.length ?? 0;
  const result = () => {
    if (!run) return null;
    const name = aiName(run.ai);
    if (run.stopped) return t("mergeRequests.review.ai.stopped", { done, total });
    if (done < total) return t("mergeRequests.review.ai.partial", { ai: name, count, done, total });
    if (!count && !rejected.length) return t("mergeRequests.review.ai.clean", { ai: name });
    return t("mergeRequests.review.ai.found", { ai: name, count });
  };
  const namesOf = ([file, ...others]: string[]) =>
    others.length ? t("mergeRequests.review.ai.moreFiles", { file, count: others.length }) : file;
  return (
    <section className="review-ai" aria-label={label}>
      {run && (
        <p role="status">
          {result()}
          {run.at !== null && (
            <time dateTime={new Date(run.at).toISOString()} title={new Date(run.at).toLocaleString(locale)}>
              {" "}
              {t("mergeRequests.review.ai.ranAt", { time: formatRelativeTime(run.at, locale) })}
            </time>
          )}
        </p>
      )}
      {run && run.head !== head && (
        <p className="merge-request-muted">{t("mergeRequests.review.ai.oldVersion", { sha: run.head.slice(0, 8) })}</p>
      )}
      {run && setup !== null && run.setup !== setup && (
        <p className="merge-request-muted">{t("mergeRequests.review.ai.setupChanged")}</p>
      )}
      {run?.error && <p role="alert">{message(run.error.replace(/^Error: /, ""))}</p>}
      {failed.length > 0 && (
        <ul className="review-ai-failed" role="alert">
          {failed.map(({ files, reason }) => (
            <li key={files[0]}>
              {t("mergeRequests.review.ai.failed", {
                files: namesOf(files),
                reason: message((reason ?? "").replace(/^Error: /, "")),
              })}
            </li>
          ))}
        </ul>
      )}
      {rejected.length > 0 && (
        <details>
          <DisclosureSummary>{t("mergeRequests.review.ai.rejected", { count: rejected.length })}</DisclosureSummary>
          <ul className="review-ai-rejected">
            {rejected.map(({ reason, text }, index) => (
              <li key={index}>
                {t(`mergeRequests.review.ai.rejected.${reason}`)} <code>{text}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!on ? (
        <>
          <p className="merge-request-muted">{t("mergeRequests.review.ai.off")}</p>
          <button type="button" onClick={onTurnOn}>
            {t("mergeRequests.review.ai.turnOn")}
          </button>
        </>
      ) : !ai ? (
        <>
          <p className="merge-request-muted">{t("mergeRequests.review.ai.codex")}</p>
          <button type="button" onClick={onSettings}>
            {t("mergeRequests.review.ai.choose")}
          </button>
        </>
      ) : (
        <>
          {!run && <p className="merge-request-muted">{t("mergeRequests.review.ai.ready", { ai: aiName(ai) })}</p>}
          <div className="review-ai-actions">
            {run?.id && done < total && (
              <button type="button" onClick={onAgain}>
                {t(run.stopped ? "mergeRequests.review.ai.continue" : "mergeRequests.review.ai.again")}
              </button>
            )}
            <button type="button" aria-disabled={!ready} onClick={() => ready && onReview()}>
              {t(run ? "mergeRequests.review.ai.reviewAgain" : "mergeRequests.review.ai.review")}
            </button>
            <button type="button" onClick={onSettings}>
              {t("mergeRequests.review.ai.change")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
