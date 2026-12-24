import { Icon } from "@/core/components/icon/WorkspaceControls";
import Skeleton from "@/core/components/feedback/Skeleton";
import { GitHubRunSummary } from "./GitHubRunSummary";
import { GitHubJobCard, GitHubStagesDag } from "./GitHubStages";
import GitLabJobLog from "./GitLabJobLog";
import {
  canRerunGitHubJob,
  isGitHubActiveStatus,
  type GitHubError,
  type GitHubJob,
  type GitHubRun,
  type GitHubRunDetail,
  type GitHubRunPage,
} from "@/core/github/github";
import { ProviderLink, Status } from "./PipelineShared";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, SetStateAction } from "react";
import type { JobLog } from "@/core/gitlab/gitlab";

export function GitHubRunDetail({
  selected,
  list,
  run,
  readBusy,
  runStatus,
  busy,
  rateLimited,
  setCancelRun,
  actRun,
  instance,
  projectUrl,
  allJobStatuses,
  runDuration,
  detail,
  stageEntries,
  totalJobs,
  singleStage,
  logJob,
  setLogSelection,
  targetKey,
  rerunJob,
  currentLogJob,
  currentLogStatus,
  log,
  refreshNow,
  focusJob,
}: {
  selected: number | null;
  list: { key: string; page: GitHubRunPage; updated: Date } | null;
  run: GitHubRun | undefined;
  readBusy: boolean;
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
  detail: GitHubRunDetail | null;
  stageEntries: [string, GitHubJob[]][];
  totalJobs: number;
  singleStage: boolean;
  logJob: GitHubJob | null;
  setLogSelection: Dispatch<SetStateAction<{ target: string; runId: number; job: GitHubJob } | null>>;
  targetKey: string;
  rerunJob: (job: GitHubJob) => Promise<void>;
  currentLogJob: GitHubJob | null;
  currentLogStatus: string;
  log: { key: string; value: JobLog | null; error: GitHubError | null } | null;
  refreshNow: () => void;
  focusJob: GitHubJob | null;
}) {
  const { t } = useI18n();
  return (
    <div className="pipeline-detail" aria-label={t("pipelines.details")}>
      {!selected && list && (
        <div className="pipelines-empty">
          <Icon name="workflow" size={24} />
          <p>{t("pipelines.selectPipeline")}</p>
        </div>
      )}
      {selected && !run && readBusy && <Skeleton rows={5} label={t("pipelines.loadingDetails")} />}
      {run && (
        <>
          <GitHubRunSummary
            run={run}
            runStatus={runStatus}
            busy={busy}
            rateLimited={rateLimited}
            setCancelRun={setCancelRun}
            actRun={actRun}
            instance={instance}
            projectUrl={projectUrl}
            allJobStatuses={allJobStatuses}
            runDuration={runDuration}
          />

          {!detail ? (
            <Skeleton rows={3} label={t("pipelines.loadingDetails")} />
          ) : (
            <>
              <section className="pipeline-dag-section" aria-label={t("pipelines.stagesAndJobs")}>
                {stageEntries.length > 0 && totalJobs > 0 ? (
                  <>
                    <div className="pipeline-dag-header">
                      <span className="pipeline-dag-label">
                        {singleStage
                          ? t("github.jobsCount", { count: totalJobs })
                          : t("pipelines.stageFlow", { count: stageEntries.length })}
                      </span>
                      <span className="pipeline-dag-hint">
                        {t(logJob ? "pipelines.closeJobHint" : "pipelines.selectJob")}
                      </span>
                    </div>
                    {singleStage ? (
                      <div className="pipeline-jobs-grid">
                        {stageEntries[0][1].map((job) => (
                          <GitHubJobCard
                            key={job.id}
                            job={job}
                            selected={logJob?.id === job.id}
                            disabled={busy || rateLimited}
                            onSelect={() =>
                              setLogSelection(logJob?.id === job.id ? null : { target: targetKey, runId: run.id, job })
                            }
                            onRerun={() => void rerunJob(job)}
                          />
                        ))}
                      </div>
                    ) : (
                      <GitHubStagesDag
                        stages={stageEntries}
                        logJobId={logJob?.id ?? null}
                        disabled={busy || rateLimited}
                        onSelectJob={(job) =>
                          setLogSelection(logJob?.id === job.id ? null : { target: targetKey, runId: run.id, job })
                        }
                        onRerunJob={(job) => void rerunJob(job)}
                      />
                    )}
                  </>
                ) : (
                  <p className="pipelines-empty">{t("pipelines.noJobs")}</p>
                )}
              </section>

              {currentLogJob ? (
                <GitLabJobLog
                  key={currentLogJob.id}
                  name={currentLogJob.name}
                  stage={singleStage ? (currentLogJob.runner_name ?? undefined) : currentLogJob.stage}
                  live={isGitHubActiveStatus(currentLogJob.status, currentLogJob.conclusion)}
                  status={<Status status={currentLogStatus} compact size={13} />}
                  jobLink={
                    <ProviderLink
                      provider="github"
                      instance={instance}
                      url={currentLogJob.html_url}
                      project={projectUrl}
                      page={run ? `actions/runs/${run.id}/job/${currentLogJob.id}` : undefined}
                    >
                      {t("github.openJobInGithub")}
                    </ProviderLink>
                  }
                  extraActions={
                    canRerunGitHubJob(currentLogJob.status, currentLogJob.conclusion) ? (
                      <button
                        type="button"
                        className="job-log-btn"
                        disabled={busy || rateLimited}
                        onClick={() => void rerunJob(currentLogJob)}
                      >
                        <Icon name="refresh-cw" size={11} />
                        {t("github.rerunJob")}
                      </button>
                    ) : null
                  }
                  log={log?.value ?? null}
                  error={log?.error ?? null}
                  errorPrefix="github"
                  steps={currentLogJob.steps}
                  busy={busy}
                  onRefresh={refreshNow}
                  onClose={() => setLogSelection(null)}
                />
              ) : (
                totalJobs > 0 && (
                  <div className="pipeline-log-empty">
                    <div className="pipeline-log-empty-icon">
                      <Icon name="terminal" size={16} />
                    </div>
                    <h4>{t("pipelines.noLogOpen")}</h4>
                    <p>{t("pipelines.selectJob")}</p>
                    {focusJob && (
                      <button
                        type="button"
                        className="pipeline-action-btn"
                        onClick={() => setLogSelection({ target: targetKey, runId: run.id, job: focusJob })}
                      >
                        {t("pipelines.openJobLog", { name: focusJob.name })}
                      </button>
                    )}
                  </div>
                )
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
