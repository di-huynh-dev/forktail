import { useId, useState } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import Markdown from "@/core/components/markdown/Markdown";
import type { ProjectProfile } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import { parseMarkdown } from "@/core/utils/markdown";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { ComposerState } from "../hooks/use-composer";
import { lineTotals, type ComposeWarning } from "../utils/compose";
import { deployEffect } from "../utils/merge";

const listedPaths = 5;

export function ComposerWarnings({ warnings }: { warnings: ComposeWarning[] }) {
  const { t } = useI18n();
  if (!warnings.length) return null;
  return (
    <ul className="merge-request-warnings">
      {warnings.map(({ key, count, branch, paths }) => (
        <li key={key}>
          {t(key, { ...(count === undefined ? {} : { count }), ...(branch === undefined ? {} : { branch }) })}
          {paths && (
            <code title={paths.join("\n")}>
              {" "}
              {paths.slice(0, listedPaths).join(", ")}
              {paths.length > listedPaths && ` +${paths.length - listedPaths}`}
            </code>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function ComposerForm({
  composer,
  profile,
  warnings,
  onShowFiles,
}: {
  composer: ComposerState;
  profile: ProjectProfile | null;
  warnings: ComposeWarning[];
  onShowFiles: () => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [previewing, setPreviewing] = useState(false);
  const { preview, checkedAt, title, description, draft, phase, targetBranch } = composer;
  const locked = phase !== "idle";
  const comparison = preview?.comparison;
  const totals = comparison && !comparison.partial ? lineTotals(comparison.files) : null;
  const deploy = targetBranch ? deployEffect(profile, targetBranch) : null;
  return (
    <div className="composer-form">
      <div className="composer-fields">
        <label htmlFor={`${id}-title`}>{t("mergeRequests.compose.titleField")}</label>
        <input
          id={`${id}-title`}
          value={title}
          readOnly={locked}
          aria-required="true"
          autoComplete="off"
          onChange={(event) => composer.writeTitle(event.target.value)}
        />
        <div className="composer-description-bar">
          <label htmlFor={`${id}-description`}>{t("mergeRequests.compose.description")}</label>
          <div className="dialog-segments" role="group" aria-label={t("mergeRequests.compose.description")}>
            {[false, true].map((item) => (
              <button
                key={String(item)}
                type="button"
                aria-pressed={item === previewing}
                onClick={() => setPreviewing(item)}
              >
                {t(item ? "mergeRequests.compose.previewText" : "mergeRequests.compose.writeText")}
              </button>
            ))}
          </div>
        </div>
        {previewing ? (
          <div className="merge-request-markdown composer-preview">
            <Markdown blocks={parseMarkdown(description)} />
          </div>
        ) : (
          <textarea
            id={`${id}-description`}
            value={description}
            readOnly={locked}
            rows={12}
            onChange={(event) => composer.writeDescription(event.target.value)}
          />
        )}
        {composer.summaryOutdated && (
          <div className="merge-request-failed" role="status">
            <span>{t("mergeRequests.compose.summaryOutdated")}</span>
            <button type="button" onClick={composer.rewriteDescription}>
              {t("mergeRequests.compose.rewrite")}
            </button>
          </div>
        )}
        <label className="merge-request-option">
          <input
            type="checkbox"
            checked={draft}
            disabled={locked}
            onChange={(event) => composer.setDraft(event.target.checked)}
          />
          <span>{t("mergeRequests.compose.draft")}</span>
        </label>
      </div>
      <aside className="composer-facts" aria-label={t("mergeRequests.compose.checked")}>
        {preview && (
          <dl className="merge-request-summary">
            <dt>{t("mergeRequests.compose.source")}</dt>
            <dd>
              <code>{preview.source.name}</code> <code>{preview.source.sha.slice(0, 8)}</code>
            </dd>
            <dt>{t("mergeRequests.compose.target")}</dt>
            <dd>
              <code>{preview.target.name}</code> <code>{preview.target.sha.slice(0, 8)}</code>
            </dd>
            {comparison && (
              <>
                <dt>{t("mergeRequests.contents")}</dt>
                <dd>
                  {t("mergeRequests.commits", { count: comparison.commits.length })} ·{" "}
                  <button type="button" className="composer-link" onClick={onShowFiles}>
                    {comparison.partial
                      ? t("mergeRequests.compose.filesAtLeast", { count: comparison.files.length })
                      : t("mergeRequests.compose.fileCount", { count: comparison.files.length })}
                  </button>
                </dd>
                <dt>{t("mergeRequests.compose.lines")}</dt>
                <dd>{totals ? `+${totals.added} −${totals.removed}` : t("mergeRequests.compose.unknownLines")}</dd>
              </>
            )}
            <dt>{t("mergeRequests.compose.checked")}</dt>
            <dd>{checkedAt !== null && formatRelativeTime(checkedAt, locale)}</dd>
          </dl>
        )}
        {deploy && (
          <p className={`dialog-note${deploy.warning ? " is-warning" : ""}`}>
            <Icon name={deploy.warning ? "triangle-alert" : "info"} size={14} />
            <span>
              {t(deploy.key, { branch: targetBranch ?? "", stage: t(`mergeRequests.stage.${deploy.stage}`) })}{" "}
              {t("mergeRequests.compose.notMerged")}
            </span>
          </p>
        )}
        <ComposerWarnings warnings={warnings} />
      </aside>
    </div>
  );
}
