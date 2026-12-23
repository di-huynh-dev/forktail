import { ProviderLink, Status } from "./PipelineShared";
import {
  activeStatus,
  canCancelPipeline,
  canRetryPipeline,
  formatPipelineDuration,
  type Pipeline,
  type PipelineVariable,
} from "@/core/gitlab/gitlab";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { PipelineProgress } from "./PipelineProgress";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, SetStateAction } from "react";

export function GitLabPipelineSummary({
  pipeline,
  pipelineTitle,
  selectedWatched,
  toggleWatch,
  busy,
  rateLimited,
  setCancel,
  act,
  instance,
  projectUrl,
  allJobStatuses,
}: {
  pipeline: Pipeline;
  pipelineTitle: string | null | undefined;
  selectedWatched: boolean;
  toggleWatch: (item: Pipeline, titleOverride?: string | null) => void;
  busy: boolean;
  rateLimited: boolean;
  setCancel: Dispatch<SetStateAction<Pipeline | null>>;
  act: (
    action: "create" | "cancel" | "retry",
    pipelineId?: number | null,
    ref?: string | null,
    variables?: PipelineVariable[],
  ) => Promise<void>;
  instance: string | null;
  projectUrl: string | null;
  allJobStatuses: string[];
}) {
  const { t, locale } = useI18n();
  return (
    <header className="pipeline-summary">
      <div className="pipeline-summary-top">
        <div className="pipeline-summary-heading">
          <div className="pipeline-summary-kicker">
            <span className="pipeline-summary-num">{t("pipelines.number", { id: pipeline.iid ?? pipeline.id })}</span>
            <Status status={pipeline.status} />
          </div>
          <h3 className="pipeline-summary-title" title={pipelineTitle ?? pipeline.ref}>
            {pipelineTitle ?? pipeline.ref}
          </h3>
        </div>
        <div className="pipeline-actions">
          {activeStatus(pipeline.status) && (
            <button
              type="button"
              className={`pipeline-action-btn pipeline-watch-btn${selectedWatched ? " is-watched" : ""}`}
              aria-pressed={selectedWatched}
              title={t(selectedWatched ? "pipelines.notify.stopWatching" : "pipelines.notify.watchPipeline")}
              onClick={() => toggleWatch(pipeline, pipelineTitle)}
            >
              <Icon name="bell" size={12} />
              <span>{t(selectedWatched ? "pipelines.notify.watching" : "pipelines.notify.watch")}</span>
              {selectedWatched && <span className="pipeline-watch-dot" aria-hidden="true" />}
            </button>
          )}
          {canCancelPipeline(pipeline.status) && (
            <button
              type="button"
              className="pipeline-action-btn is-danger"
              disabled={busy || rateLimited}
              onClick={() => setCancel(pipeline)}
            >
              <Icon name="x" size={12} />
              {t("pipelines.cancel")}
            </button>
          )}
          {canRetryPipeline(pipeline.status) && (
            <button
              type="button"
              className="pipeline-action-btn"
              disabled={busy || rateLimited}
              onClick={() => void act("retry", pipeline.id)}
            >
              <Icon name="refresh-cw" size={12} />
              {t("pipelines.retryFailedJobs")}
            </button>
          )}
          <ProviderLink
            provider="gitlab"
            instance={instance!}
            url={pipeline.web_url}
            project={projectUrl}
            page={`-/pipelines/${pipeline.id}`}
            className="pipeline-action-btn"
          >
            {t("pipelines.openInGitlab")}
          </ProviderLink>
        </div>
      </div>
      <div className="pipeline-meta-chips">
        <span className="pipeline-meta-chip">
          <Icon name="git-branch" size={11} />
          <code>{pipeline.ref}</code>
        </span>
        <span className="pipeline-meta-chip">
          <code>{pipeline.sha.slice(0, 8)}</code>
        </span>
        {pipeline.user && <span className="pipeline-meta-text">{pipeline.user.name}</span>}
        {pipeline.source && <span className="pipeline-meta-text">· {pipeline.source}</span>}
        <span className="pipeline-meta-text">
          ·{" "}
          <time dateTime={pipeline.created_at} title={new Date(pipeline.created_at).toLocaleString(locale)}>
            {formatRelativeTime(Date.parse(pipeline.created_at), locale)}
          </time>
        </span>
      </div>
      <PipelineProgress
        statuses={allJobStatuses}
        duration={pipeline.duration != null ? formatPipelineDuration(pipeline.duration) : null}
      />
    </header>
  );
}
