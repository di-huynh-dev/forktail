import Skeleton from "@/core/components/feedback/Skeleton";
import { pipelineStatusKey } from "@/core/gitlab/gitlab";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { ProjectPipelines } from "../hooks/use-pipeline-overview";
import { pipelineSummary, type BranchPipeline } from "../utils/pipeline-overview";
import { StatusGlyph } from "./PipelineShared";
import "./PipelineOverviewCell.css";

export default function PipelineOverviewCell({
  repository,
  project,
  onOpen,
}: {
  repository: string;
  project: ProjectPipelines | null | undefined;
  onOpen: (pipeline: BranchPipeline) => void;
}) {
  const { t, message, locale } = useI18n();
  if (project === null)
    return (
      <span className="pipeline-overview" title={t("pipelines.overview.notConnected")}>
        <span aria-hidden="true">–</span>
        <span className="sr-only">{t("pipelines.overview.notConnected")}</span>
      </span>
    );
  const error = project?.error ? message(project.error) : null;
  if (!project?.newest)
    return error ? (
      <span className="pipeline-overview" title={error}>
        {t("pipelines.overview.unreadable")}
        <span className="sr-only">{error}</span>
      </span>
    ) : (
      <Skeleton rows={1} label={t("common.loading")} />
    );
  const describe = ({ branch, workflow, status, sha, createdAt }: BranchPipeline) =>
    [
      `${workflow ? `${branch} · ${workflow}` : branch}: ${t(pipelineStatusKey(status))}`,
      sha.slice(0, 7),
      formatRelativeTime(createdAt, locale),
    ].join(" · ");
  const notes = error ? [t("pipelines.overview.notRefreshed", { error })] : [];
  const describeAll = (pipelines: BranchPipeline[]) => [...pipelines.map(describe), ...notes].join("\n");
  const { failed, active, latest } = pipelineSummary(project.newest, Date.now());
  const newest = active ?? latest;
  if (failed.length)
    return (
      <span className="pipeline-overview">
        {[...new Set(failed.map(({ branch }) => branch))].map((branch) => {
          const failures = failed.filter((pipeline) => pipeline.branch === branch);
          return (
            <button
              key={branch}
              type="button"
              className="pipeline-overview-failed"
              aria-label={t("pipelines.overview.openFailed", { name: repository, branch })}
              title={describeAll(failures)}
              onClick={() => onOpen(failures[0])}
            >
              <StatusGlyph status="failed" size={12} />
              {t(pipelineStatusKey("failed"))}
              <span>{branch}</span>
            </button>
          );
        })}
      </span>
    );
  if (!newest)
    return (
      <span className="pipeline-overview" title={notes.join("\n") || undefined}>
        {t("pipelines.overview.none")}
      </span>
    );
  return (
    <span className="pipeline-overview" title={describeAll(project.newest)}>
      <StatusGlyph status={newest.status} size={12} />
      <span>
        {newest.status === "failed"
          ? t("pipelines.overview.failedAt", { time: formatRelativeTime(newest.createdAt, locale) })
          : t(pipelineStatusKey(newest.status))}
      </span>
      <span className="pipeline-overview-branch">{newest.branch}</span>
    </span>
  );
}
