import { DisclosureSummary } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { ProjectReview, RuleSet } from "../types/review.types";
import { checkIds } from "../utils/findings";

const toggled = <T,>(items: T[], item: T) =>
  items.includes(item) ? items.filter((other) => other !== item) : [...items, item];

export default function ReviewRules({
  review: { checksOff, ai, rulesOff, rules },
  sets,
  onChange,
  onSettings,
}: {
  review: ProjectReview;
  sets: RuleSet[];
  onChange: (value: Partial<ProjectReview>) => void;
  onSettings: () => void;
}) {
  const { t } = useI18n();
  const on = checkIds.length - checksOff.length;
  const total = checkIds.length;
  const count = sets.filter(({ id }) => !rulesOff.includes(id)).length + (rules.trim() ? 1 : 0);
  return (
    <details>
      <DisclosureSummary>
        {ai
          ? t("mergeRequests.review.rulesWithAi", { on, total, count })
          : t("mergeRequests.review.rules", { on, total })}
      </DisclosureSummary>
      <fieldset className="review-checks">
        <legend>{t("mergeRequests.review.rulesScope")}</legend>
        {checkIds.map((check) => (
          <label key={check} className="merge-request-option">
            <input
              type="checkbox"
              checked={!checksOff.includes(check)}
              onChange={() => onChange({ checksOff: toggled(checksOff, check) })}
            />
            {t(`mergeRequests.review.check.${check}`)}
          </label>
        ))}
        <label className="merge-request-option review-allow">
          <input type="checkbox" checked={ai} onChange={() => onChange({ ai: !ai })} />
          {t("mergeRequests.review.ai.allow")}
        </label>
      </fieldset>
      {ai && (
        <fieldset className="review-checks">
          <legend>{t("mergeRequests.review.rules.sets")}</legend>
          {sets.map(({ id, name, files }) => (
            <label key={id} className="merge-request-option">
              <input
                type="checkbox"
                checked={!rulesOff.includes(id)}
                onChange={() => onChange({ rulesOff: toggled(rulesOff, id) })}
              />
              <span>
                {name}
                {files && <code>{files}</code>}
              </span>
            </label>
          ))}
          {!sets.length && <p className="merge-request-muted">{t("mergeRequests.review.rules.setsNone")}</p>}
          <button type="button" onClick={onSettings}>
            {t("mergeRequests.review.rules.setsManage")}
          </button>
          <label className="review-own-rules">
            {t("mergeRequests.review.rules.own")}
            <textarea
              rows={4}
              value={rules}
              placeholder={t("mergeRequests.review.rules.ownPlaceholder")}
              onChange={(event) => onChange({ rules: event.target.value })}
            />
          </label>
        </fieldset>
      )}
    </details>
  );
}
