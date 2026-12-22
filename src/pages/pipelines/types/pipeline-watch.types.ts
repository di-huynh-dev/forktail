import { type GitLabTarget, type PipelineJob } from "@/core/gitlab/gitlab";

export type WatchedPipeline = {
  key: string;
  targetKey: string;
  repositoryPath: string;
  target: GitLabTarget;
  projectLabel: string;
  pipelineId: number;
  iid: number | null;
  ref: string;
  title: string | null;
  status: string;
  addedAt: number;
  lastCheckedAt: number;
  retryAt: number;
  failures: number;
};

export type PipelineWatchInput = {
  targetKey: string;
  repositoryPath: string;
  target: GitLabTarget;
  projectLabel: string;
  pipelineId: number;
  iid: number | null;
  ref: string;
  title: string | null;
  status: string;
};

export type PipelineAlert = {
  id: string;
  repositoryPath: string;
  pipelineId: number;
  iid: number | null;
  ref: string;
  title: string | null;
  projectLabel: string;
  outcome: "success" | "failed";
  failedJob: PipelineJob | null;
  duration: number | null;
  passedJobs: number;
  totalJobs: number;
  finishedAt: number;
};

export type PipelineNavigationRequest = {
  repositoryPath: string;
  pipelineId: number;
  job?: PipelineJob | null;
};

export type PipelineWatchSnapshot = {
  watched: WatchedPipeline[];
  unreadByRepo: Record<string, PipelineAlert[]>;
};

export type Translator = (key: string, parameters?: Record<string, string | number>) => string;
export type Navigator = (request: PipelineNavigationRequest) => void;
