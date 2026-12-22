import { type PipelineDetail } from "@/core/gitlab/gitlab";
import type { WatchedPipeline, PipelineAlert } from "../types/pipeline-watch.types";

export function pipelineWatchKey(targetKey: string, pipelineId: number) {
  return `${targetKey}|${pipelineId}`;
}

export function summarizePipelineAlert(
  watch: Pick<WatchedPipeline, "repositoryPath" | "pipelineId" | "iid" | "ref" | "title" | "projectLabel">,
  detail: PipelineDetail | null,
  outcome: "success" | "failed",
  now = Date.now(),
): PipelineAlert {
  const pipeline = detail?.pipeline;
  const jobs = detail?.jobs ?? [];
  const triggers = detail?.triggers ?? [];
  const allStatuses = [
    ...jobs.map((job) => job.status),
    ...triggers.map((job) => job.downstream_pipeline?.status ?? job.status),
  ];
  const passedJobs = allStatuses.filter((status) => status === "success").length;
  const failedJob =
    outcome === "failed"
      ? (jobs.find((job) => job.status === "failed" && !job.allow_failure) ??
        jobs.find((job) => job.status === "failed") ??
        null)
      : null;
  return {
    id: `${watch.repositoryPath}|${watch.pipelineId}|${now}`,
    repositoryPath: watch.repositoryPath,
    pipelineId: watch.pipelineId,
    iid: pipeline?.iid ?? watch.iid,
    ref: pipeline?.ref ?? watch.ref,
    title: pipeline?.title ?? watch.title,
    projectLabel: watch.projectLabel,
    outcome,
    failedJob,
    duration: pipeline?.duration ?? null,
    passedJobs,
    totalJobs: allStatuses.length,
    finishedAt: now,
  };
}
