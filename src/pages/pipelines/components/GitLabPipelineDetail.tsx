import { Icon } from "@/core/components/icon/WorkspaceControls";
import Skeleton from "@/core/components/feedback/Skeleton";
import { GitLabPipelineSummary } from "./GitLabPipelineSummary";
import { PipelineStagesDag, type StageEntry } from "./GitLabStages";
import GitLabJobLog from "./GitLabJobLog";
import {
  activeStatus,
  type GitLabError,
  type JobAction,
  type JobLog,
  type Pipeline,
  type PipelineDetail,
  type PipelineJob,
  type PipelinePage,
  type PipelineVariable,
} from "@/core/gitlab/gitlab";
import { ProviderLink, Status } from "./PipelineShared";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, SetStateAction } from "react";

export function GitLabPipelineDetail({
  selected,
  list,
  pipeline,
  readBusy,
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
  detail,
  stageEntries,
  logJob,
  setLogSelection,
  targetKey,
  setPlay,
  actOnJob,
  currentLogJob,
  log,
  refreshNow,
  focusJob,
}: {
  selected: number | null;
  list: { key: string; page: PipelinePage; updated: Date } | null;
  pipeline: Pipeline | undefined;
  readBusy: boolean;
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
  detail: PipelineDetail | null;
  stageEntries: [string, StageEntry[]][];
  logJob: PipelineJob | null;
  setLogSelection: Dispatch<SetStateAction<{ target: string; pipeline: number; job: PipelineJob } | null>>;
  targetKey: string;
  setPlay: Dispatch<SetStateAction<PipelineJob | null>>;
  actOnJob: (action: JobAction, job: PipelineJob) => Promise<void>;
  currentLogJob: PipelineJob | null;
  log: { key: string; value: JobLog | null; error: GitLabError | null } | null;
  refreshNow: () => void;
  focusJob: PipelineJob;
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
      {selected && !pipeline && readBusy && <Skeleton rows={5} label={t("pipelines.loadingDetails")} />}
      {pipeline && (
        <>
          <GitLabPipelineSummary
            pipeline={pipeline}
            pipelineTitle={pipelineTitle}
            selectedWatched={selectedWatched}
            toggleWatch={toggleWatch}
            busy={busy}
            rateLimited={rateLimited}
            setCancel={setCancel}
            act={act}
            instance={instance}
            projectUrl={projectUrl}
            allJobStatuses={allJobStatuses}
          />
          {!detail ? (
            <Skeleton rows={3} label={t("pipelines.loadingDetails")} />
          ) : (
            <>
              <section className="pipeline-dag-section" aria-label={t("pipelines.stagesAndJobs")}>
                {stageEntries.length > 0 ? (
                  <>
                    <div className="pipeline-dag-header">
                      <span className="pipeline-dag-label">
                        {t("pipelines.stageFlow", { count: stageEntries.length })}
                      </span>
                      <span className="pipeline-dag-hint">
                        {t(logJob ? "pipelines.closeJobHint" : "pipelines.selectJob")}
                      </span>
                    </div>
                    <PipelineStagesDag
                      stages={stageEntries}
                      instance={instance!}
                      projectUrl={projectUrl}
                      logJobId={logJob?.id ?? null}
                      disabled={busy || rateLimited}
                      onSelectJob={(job) =>
                        setLogSelection(
                          logJob?.id === job.id ? null : { target: targetKey, pipeline: pipeline.id, job },
                        )
                      }
                      onJobAction={(action, job) => (action === "play" ? setPlay(job) : void actOnJob(action, job))}
                    />
                  </>
                ) : (
                  <p className="pipelines-empty">{t("pipelines.noJobs")}</p>
                )}
              </section>
              {logJob ? (
                <GitLabJobLog
                  key={logJob.id}
                  name={logJob.name}
                  stage={currentLogJob?.stage ?? logJob.stage}
                  live={activeStatus(currentLogJob?.status ?? logJob.status)}
                  status={<Status status={currentLogJob?.status ?? logJob.status} compact size={13} />}
                  jobLink={
                    <ProviderLink
                      provider="gitlab"
                      instance={instance!}
                      url={logJob.web_url}
                      project={projectUrl}
                      page={`-/jobs/${logJob.id}`}
                    >
                      {t("pipelines.openJobInGitlab")}
                    </ProviderLink>
                  }
                  log={log?.value ?? null}
                  error={log?.error ?? null}
                  busy={busy}
                  onRefresh={refreshNow}
                  onClose={() => setLogSelection(null)}
                />
              ) : (
                stageEntries.length > 0 && (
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
                        onClick={() => setLogSelection({ target: targetKey, pipeline: pipeline.id, job: focusJob })}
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
