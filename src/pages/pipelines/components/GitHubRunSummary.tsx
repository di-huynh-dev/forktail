import { ProviderLink, Status, formatDuration } from "./PipelineShared";
import { canCancelGitHubRun, canRerunFailedGitHubRun, canRerunGitHubRun, type GitHubRun } from "@/core/github/github";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { PipelineProgress } from "./PipelineProgress";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, SetStateAction } from "react";

export function GitHubRunSummary({
  run,
  runStatus,
  busy,
  rateLimited,
  setCancelRun,
  actRun,
  instance,
  projectUrl,
  allJobStatuses,
  runDuration,
}: {
  run: GitHubRun;
  runStatus: string;
  busy: boolean;
  rateLimited: boolean;
  setCancelRun: Dispatch<SetStateAction<GitHubRun | null>>;
  actRun: (
    action: "cancel" | "rerun" | "rerun_failed" | "dispatch",
    opts?: { runId?: number; workflowId?: number; reference?: string; inputs?: Record<string, string> },
  ) => Promise<void>;
  instance: string;
  projectUrl: string | null;
  allJobStatuses: string[];
  runDuration: number | null;
}) {
  const { t, locale } = useI18n();
  return (
    <header className="pipeline-summary">
      <div className="pipeline-summary-top">
        <div className="pipeline-summary-heading">
          <div className="pipeline-summary-kicker">
            <span className="pipeline-summary-num">
              {run.workflow_name} #{run.run_number}
            </span>
            <Status status={runStatus} />
            {run.event && (
              <span className="pipeline-meta-chip">
                <code>{run.event}</code>
              </span>
            )}
          </div>
          <h3 className="pipeline-summary-title" title={run.title ?? run.workflow_name}>
            {run.title ?? run.workflow_name}
          </h3>
        </div>
        <div className="pipeline-actions">
          {canCancelGitHubRun(run.status, run.conclusion) && (
            <button
              type="button"
              className="pipeline-action-btn is-danger"
              disabled={busy || rateLimited}
              onClick={() => setCancelRun(run)}
            >
              <Icon name="x" size={12} />
              {t("pipelines.cancel")}
            </button>
          )}
          {canRerunFailedGitHubRun(run.status, run.conclusion) && (
            <button
              type="button"
              className="pipeline-action-btn"
              disabled={busy || rateLimited}
              onClick={() => void actRun("rerun_failed", { runId: run.id })}
            >
              <Icon name="refresh-cw" size={12} />
              {t("pipelines.retryFailedJobs")}
            </button>
          )}
          {canRerunGitHubRun(run.status, run.conclusion) && (
            <button
              type="button"
              className="pipeline-action-btn"
              disabled={busy || rateLimited}
              onClick={() => void actRun("rerun", { runId: run.id })}
            >
              <Icon name="refresh-cw" size={12} />
              {t("github.rerunAll")}
            </button>
          )}
          <ProviderLink
            provider="github"
            instance={instance}
            url={run.html_url}
            project={projectUrl}
            page={`actions/runs/${run.id}`}
            className="pipeline-action-btn"
          >
            {t("github.openInGithub")}
          </ProviderLink>
        </div>
      </div>
      <div className="pipeline-meta-chips">
        {run.ref && (
          <span className="pipeline-meta-chip">
            <Icon name="git-branch" size={11} />
            <code>{run.ref}</code>
          </span>
        )}
        <span className="pipeline-meta-chip">
          <code>{run.sha.slice(0, 8)}</code>
        </span>
        {run.actor && <span className="pipeline-meta-text">@{run.actor}</span>}
        <span className="pipeline-meta-text">
          ·{" "}
          <time dateTime={run.created_at} title={new Date(run.created_at).toLocaleString(locale)}>
            {formatRelativeTime(Date.parse(run.created_at), locale)}
          </time>
        </span>
      </div>
      <PipelineProgress
        statuses={allJobStatuses}
        duration={runDuration !== null ? formatDuration(runDuration) : null}
      />
    </header>
  );
}
