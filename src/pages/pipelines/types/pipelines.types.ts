import type { GitLabError, JobLog, PipelineDetail, PipelineJob, PipelinePage } from "@/core/gitlab/gitlab";
import type { GitHubError, GitHubRunDetail, GitHubRunPage } from "@/core/github/github";

export type PipelineJumpTarget = { id: number; pipelineId: number; job?: PipelineJob | null };

export type GitLabLoaded = {
  list: { key: string; page: PipelinePage; updated: Date };
  detail: { key: string; value: PipelineDetail } | null;
  log: { key: string; value: JobLog | null; error: GitLabError | null } | null;
};

export type GitHubLoaded = {
  list: { key: string; page: GitHubRunPage; updated: Date };
  detail: { key: string; value: GitHubRunDetail } | null;
  log: { key: string; value: JobLog | null; error: GitHubError | null } | null;
};
