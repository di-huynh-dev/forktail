import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { canRerunGitHubJob, durationSeconds, normalizeGitHubStatus, type GitHubJob } from "@/core/github/github";
import { Status, formatDuration } from "./PipelineShared";
import { useStageConnectors } from "../hooks/use-stage-connectors";
import { StageConnectors } from "./StageConnectors";

export function jobStepSummary(job: GitHubJob, t: (key: string, params?: Record<string, string | number>) => string) {
  const status = normalizeGitHubStatus(job.status, job.conclusion);
  const secs = durationSeconds(job.started_at, job.completed_at);
  const dur = secs !== null ? formatDuration(secs) : null;
  if (job.steps.length > 0) {
    const done = job.steps.filter((s) => normalizeGitHubStatus(s.status, s.conclusion) === "success").length;
    const active = job.steps.find((s) => normalizeGitHubStatus(s.status, s.conclusion) === "running");
    if (status === "running" && active) {
      return t("github.jobStepRunning", { current: active.number, total: job.steps.length });
    }
    const stepText = t("github.jobStepCount", { done, total: job.steps.length });
    return dur ? `${stepText} · ${dur}` : stepText;
  }
  return dur ?? t(`gitlab.status.${status}`);
}

export function GitHubJobCard({
  job,
  selected,
  disabled,
  onSelect,
  onRerun,
}: {
  job: GitHubJob;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  onRerun: () => void;
}) {
  const { t } = useI18n();
  const status = normalizeGitHubStatus(job.status, job.conclusion);
  const canRerun = canRerunGitHubJob(job.status, job.conclusion);
  const sub = jobStepSummary(job, t);
  return (
    <div className="pipeline-job-row">
      <button
        type="button"
        className="pipeline-job"
        data-status={status}
        aria-pressed={selected}
        title={t("pipelines.showJobLogs", { name: job.name })}
        onClick={onSelect}
      >
        <Status status={status} compact size={15} />
        <span className="pipeline-job-info">
          <span className="pipeline-job-name">{job.name}</span>
          <span className="pipeline-job-sub">{sub}</span>
        </span>
      </button>
      {canRerun && (
        <button
          type="button"
          className="pipeline-job-action"
          data-action="retry"
          data-quiet={status === "success" ? "" : undefined}
          disabled={disabled}
          aria-label={t("pipelines.job.retry", { name: job.name })}
          title={t("pipelines.job.retry", { name: job.name })}
          onClick={onRerun}
        >
          <Icon name="refresh-cw" size={11} />
        </button>
      )}
    </div>
  );
}

export function GitHubStagesDag({
  stages,
  logJobId,
  disabled,
  onSelectJob,
  onRerunJob,
}: {
  stages: [string, GitHubJob[]][];
  logJobId: number | null;
  disabled: boolean;
  onSelectJob: (job: GitHubJob) => void;
  onRerunJob: (job: GitHubJob) => void;
}) {
  const stageSignature = stages
    .map(([name, jobs]) => `${name}:${jobs.map((j) => `${j.id}:${j.status}:${j.conclusion ?? ""}`).join(",")}`)
    .join("|");

  const { canvasRef, connectors, svgSize } = useStageConnectors(stageSignature);

  return (
    <div className="pipeline-stages" ref={canvasRef}>
      <StageConnectors connectors={connectors} size={svgSize} />
      {stages.map(([stage, jobs]) => {
        const done = jobs.filter((job) => normalizeGitHubStatus(job.status, job.conclusion) === "success").length;
        return (
          <section className="pipeline-stage" key={stage} aria-label={stage}>
            <div className="pipeline-stage-head">
              <h4>{stage}</h4>
              <span className="pipeline-stage-count">
                {done}/{jobs.length}
              </span>
            </div>
            {jobs.map((job) => (
              <GitHubJobCard
                key={job.id}
                job={job}
                selected={logJobId === job.id}
                disabled={disabled}
                onSelect={() => onSelectJob(job)}
                onRerun={() => onRerunJob(job)}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}
