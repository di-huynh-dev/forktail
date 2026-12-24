import Skeleton from "@/core/components/feedback/Skeleton";
import { useI18n } from "@/core/i18n/i18n";
import type { ProjectReviews } from "../utils/reviews";
import "./Reviews.css";

export default function ReviewCell({
  repository,
  reviews,
  expanded,
  controls,
  onToggle,
}: {
  repository: string;
  reviews: ProjectReviews | null | undefined;
  expanded: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const { t, message } = useI18n();
  const nothing = (label: string) => (
    <span className="review-none" title={label}>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{label}</span>
    </span>
  );
  if (reviews === null) return nothing(t("mergeRequests.notConnected"));
  const error = reviews?.error ? message(reviews.error) : null;
  if (!reviews?.entries)
    return error ? (
      <span className="review-none" title={error}>
        {t("mergeRequests.unreadable")}
        <span className="sr-only">{error}</span>
      </span>
    ) : (
      <Skeleton rows={1} label={t("common.loading")} />
    );
  const count = reviews.entries.length;
  if (!count) return nothing(t("mergeRequests.nothingToReview"));
  return (
    <button
      type="button"
      className="review-count"
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      aria-label={t("mergeRequests.toReviewOf", { name: repository, count })}
      title={reviews.entries
        .map(({ request }) => `${t("mergeRequests.number", { iid: request.iid })} ${request.title}`)
        .join("\n")}
      onClick={onToggle}
    >
      {t("mergeRequests.toReview", { count })}
    </button>
  );
}
