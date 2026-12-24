import { useState } from "react";
import { DisclosureSummary, Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { AiRequest } from "@/core/preferences/git-preferences";
import { useLoaded } from "@/core/utils/use-loaded";
import reviewApi from "../services/review.api";
import type { Prepared } from "../types/review.types";

const pageSize = 200;

function ExactText({ id, parts }: { id: string; parts: number }) {
  const { t, message } = useI18n();
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState(0);
  const loaded = useLoaded(open ? `${id}:${part}` : null, () => reviewApi.part({ id, part }));
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <DisclosureSummary>{t("mergeRequests.review.preview.exact")}</DisclosureSummary>
      {parts > 1 && (
        <div className="dialog-segments" role="group" aria-label={t("mergeRequests.review.preview.exact")}>
          {Array.from({ length: parts }, (_, index) => (
            <button key={index} type="button" aria-pressed={index === part} onClick={() => setPart(index)}>
              {t("mergeRequests.review.preview.part", { number: index + 1 })}
            </button>
          ))}
        </div>
      )}
      <pre tabIndex={0} aria-label={t("mergeRequests.review.preview.exact")}>
        {loaded?.value
          ? `${loaded.value.system}\n${loaded.value.message}`
          : loaded
            ? message(String(loaded.error))
            : t("common.loading")}
      </pre>
    </details>
  );
}

export default function PreparedReview({
  prepared: { id, files, parts, rules, problem },
  ai,
  excluded,
  onExclude,
}: {
  prepared: Prepared;
  ai: AiRequest;
  excluded: string[];
  onExclude: (paths: string[]) => void;
}) {
  const { t, message, locale } = useI18n();
  const [shown, setShown] = useState(pageSize);
  const number = (value: number) => value.toLocaleString(locale);
  const offered = files.filter(({ held }) => held === null || held === "excluded");
  const held = files.filter((file) => !offered.includes(file));
  const sent = files.filter((file) => file.held === null);
  const size = number(parts.reduce((sum, part) => sum + part.size, 0));
  const masked = sent.reduce((sum, file) => sum + file.masked, 0);
  return (
    <>
      <p className="dialog-note">
        <Icon name="info" size={13} />
        <span>
          {t(`mergeRequests.review.preview.goesTo.${ai.provider}`)}{" "}
          {t("mergeRequests.review.preview.size", { count: sent.length, size })}
          {parts.length > 1 && `, ${t("mergeRequests.review.preview.parts", { count: parts.length })}`}
          {". "}
          {masked
            ? t("mergeRequests.review.preview.masked", { count: masked })
            : t("mergeRequests.review.preview.maskedNone")}
        </span>
      </p>
      {problem && (
        <p className="dialog-note is-warning" role="alert">
          <Icon name="triangle-alert" size={13} />
          <span>{t(`mergeRequests.review.preview.problem.${problem}`, { count: parts.length })}</span>
        </p>
      )}
      {offered.length > 0 && (
        <section className="review-preview-files" aria-label={t("mergeRequests.review.preview.files")}>
          <div className="review-preview-heading">
            <h3>{t("mergeRequests.review.preview.files")}</h3>
            {offered.length > 1 && (
              <button type="button" onClick={() => onExclude(excluded.length ? [] : offered.map((file) => file.path))}>
                {t(excluded.length ? "mergeRequests.review.preview.all" : "mergeRequests.review.preview.none")}
              </button>
            )}
          </div>
          <ul>
            {offered.slice(0, shown).map(({ path, size: length, masked: hidden }) => (
              <li key={path}>
                <label className="merge-request-option">
                  <input
                    type="checkbox"
                    checked={!excluded.includes(path)}
                    onChange={() =>
                      onExclude(
                        excluded.includes(path) ? excluded.filter((other) => other !== path) : [...excluded, path],
                      )
                    }
                  />
                  <code>{path}</code>
                  {hidden > 0 && <small>{t("mergeRequests.review.preview.maskedIn", { count: hidden })}</small>}
                  {length > 0 && <small>{number(length)}</small>}
                </label>
              </li>
            ))}
          </ul>
          {offered.length > shown && (
            <button type="button" onClick={() => setShown((current) => current + pageSize)}>
              {t("mergeRequests.compose.showMore", { shown, count: offered.length })}
            </button>
          )}
        </section>
      )}
      {held.length > 0 && (
        <details>
          <DisclosureSummary>{t("mergeRequests.review.preview.held", { count: held.length })}</DisclosureSummary>
          <ul>
            {held.slice(0, pageSize).map(({ path, held: reason }) => (
              <li key={path}>
                <code>{path}</code> <small>{t(`mergeRequests.review.preview.held.${reason}`)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
      <section aria-label={t("mergeRequests.review.preview.rules")}>
        <h3>{t("mergeRequests.review.preview.rules")}</h3>
        {rules.length ? (
          <ul>
            {rules.map(({ id: set, name, used, error }) => (
              <li key={set}>
                <span>{name}</span>{" "}
                {error ? (
                  <small className="review-preview-error">{message(error.replace(/^Error: /, ""))}</small>
                ) : (
                  !used && <small>{t("mergeRequests.review.preview.ruleUnused")}</small>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="merge-request-muted">{t("mergeRequests.review.preview.rulesNone")}</p>
        )}
      </section>
      {id !== null && <ExactText key={id} id={id} parts={parts.length} />}
    </>
  );
}
