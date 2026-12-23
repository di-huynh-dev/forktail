import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import {
  formatPipelineDuration,
  jobAction,
  pipelineStatusKey,
  pipelineStatuses,
  type JobAction,
  type PipelineJob,
} from "@/core/gitlab/gitlab";
import { ProviderLink, Status } from "./PipelineShared";
import { useStageConnectors } from "../hooks/use-stage-connectors";
import { StageConnectors } from "./StageConnectors";

export type StageEntry = { job: PipelineJob; trigger: boolean };

export function PipelineStagesDag({
  stages,
  instance,
  projectUrl,
  logJobId,
  disabled,
  onSelectJob,
  onJobAction,
}: {
  stages: [string, StageEntry[]][];
  instance: string;
  projectUrl: string | null;
  logJobId: number | null;
  disabled: boolean;
  onSelectJob: (job: PipelineJob) => void;
  onJobAction: (action: JobAction, job: PipelineJob) => void;
}) {
  const { t } = useI18n();
  const stageSignature = stages
    .map(([name, jobs]) => `${name}:${jobs.map((e) => `${e.job.id}:${e.job.status}`).join(",")}`)
    .join("|");

  const { canvasRef, connectors, svgSize } = useStageConnectors(stageSignature);

  return (
    <div className="pipeline-stages" ref={canvasRef}>
      <StageConnectors connectors={connectors} size={svgSize} />
      {stages.map(([stage, jobs]) => {
        const done = jobs.filter(
          ({ job, trigger }) => (trigger ? (job.downstream_pipeline?.status ?? job.status) : job.status) === "success",
        ).length;
        return (
          <section className="pipeline-stage" key={stage} aria-label={stage}>
            <div className="pipeline-stage-head">
              <h4>{stage}</h4>
              <span className="pipeline-stage-count">
                {done}/{jobs.length}
              </span>
            </div>
            {jobs.map(({ job, trigger }) =>
              trigger ? (
                <ProviderLink
                  provider="gitlab"
                  key={`trigger:${job.id}`}
                  instance={instance}
                  url={job.downstream_pipeline?.web_url ?? job.web_url}
                  project={projectUrl}
                  page={job.downstream_pipeline ? undefined : `-/jobs/${job.id}`}
                  className="pipeline-trigger-link"
                >
                  <span className="pipeline-job" data-status={job.downstream_pipeline?.status ?? job.status}>
                    <Status status={job.downstream_pipeline?.status ?? job.status} compact size={15} />
                    <span className="pipeline-job-info">
                      <span className="pipeline-job-name">{job.name}</span>
                      <span className="pipeline-job-sub">{t("pipelines.downstream")}</span>
                    </span>
                    <span className="pipeline-trigger-arrow" aria-hidden="true">
                      <Icon name="square-arrow-out-up-right" size={11} />
                    </span>
                  </span>
                </ProviderLink>
              ) : (
                <JobRow
                  key={`job:${job.id}`}
                  job={job}
                  selected={logJobId === job.id}
                  disabled={disabled}
                  onSelect={() => onSelectJob(job)}
                  onAction={(action) => onJobAction(action, job)}
                />
              ),
            )}
          </section>
        );
      })}
    </div>
  );
}

export const jobActionIcons: Record<JobAction, string> = { play: "play", cancel: "square", retry: "refresh-cw" };

export function JobRow({
  job,
  selected,
  disabled,
  onSelect,
  onAction,
}: {
  job: PipelineJob;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  onAction: (action: JobAction) => void;
}) {
  const { t } = useI18n();
  const action = jobAction(job.status);
  const statusLabel = pipelineStatuses.includes(job.status as (typeof pipelineStatuses)[number])
    ? t(pipelineStatusKey(job.status))
    : job.status;
  const subText =
    job.duration !== null
      ? formatPipelineDuration(job.duration)
      : job.allow_failure
        ? t("pipelines.job.allowedToFail")
        : statusLabel;
  return (
    <div className="pipeline-job-row">
      <button
        type="button"
        className="pipeline-job"
        data-status={job.status}
        aria-pressed={selected}
        title={t("pipelines.showJobLogs", { name: job.name })}
        onClick={onSelect}
      >
        <Status status={job.status} compact size={15} />
        <span className="pipeline-job-info">
          <span className="pipeline-job-name">{job.name}</span>
          <span className="pipeline-job-sub">{subText}</span>
        </span>
      </button>
      {action && (
        <button
          type="button"
          className="pipeline-job-action"
          data-action={action}
          data-quiet={action === "retry" && job.status === "success" ? "" : undefined}
          disabled={disabled}
          aria-label={t(`pipelines.job.${action}`, { name: job.name })}
          title={t(`pipelines.job.${action}`, { name: job.name })}
          onClick={() => onAction(action)}
        >
          <Icon name={jobActionIcons[action]} size={11} />
        </button>
      )}
    </div>
  );
}
