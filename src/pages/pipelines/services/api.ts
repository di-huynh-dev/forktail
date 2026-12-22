import { invoke } from "@/libs/tauri/tauri-core";
import type {
  GitLabProject,
  GitLabTarget,
  GitLabUser,
  JobAction,
  JobLog,
  Pipeline,
  PipelineDetail,
  PipelineJob,
  PipelinePage,
  PipelineVariable,
} from "@/core/gitlab/gitlab";
import type {
  GitHubProject,
  GitHubRemote,
  GitHubRunDetail,
  GitHubRunPage,
  GitHubTarget,
  GitHubUser,
  GitHubWorkflow,
} from "../utils/github";

const pipelinesApi = {
  gitlabConnection: (args: { instance: string }): Promise<GitLabUser> => invoke("gitlab_connection", args),
  gitlabProject: (args: { target: GitLabTarget }): Promise<GitLabProject> => invoke("gitlab_project", args),
  gitlabPipelines: (args: {
    target: GitLabTarget;
    pageNumber: number;
    reference: string;
    status: string;
    discovery?: { username: string; createdAfter: string };
  }): Promise<PipelinePage> => invoke("gitlab_pipelines", args),
  gitlabPipelineDetail: (args: { target: GitLabTarget; pipelineId: number }): Promise<PipelineDetail> =>
    invoke("gitlab_pipeline_detail", args),
  gitlabPipelineAction: (args: {
    target: GitLabTarget;
    action: string;
    pipelineId: number | null;
    reference: string | null;
    variables: PipelineVariable[];
  }): Promise<Pipeline> => invoke("gitlab_pipeline_action", args),
  gitlabJobAction: (args: { target: GitLabTarget; action: JobAction; jobId: number }): Promise<PipelineJob> =>
    invoke("gitlab_job_action", args),
  gitlabJobLog: (args: { target: GitLabTarget; jobId: number }): Promise<JobLog> => invoke("gitlab_job_log", args),
  githubConnection: (args: { instance: string }): Promise<GitHubUser> => invoke("github_connection", args),
  githubRemotes: (args: { path: string; instances: string[] }): Promise<GitHubRemote[]> =>
    invoke("github_remotes", args),
  githubProject: (args: { target: GitHubTarget }): Promise<GitHubProject> => invoke("github_project", args),
  githubWorkflows: (args: { target: GitHubTarget }): Promise<GitHubWorkflow[]> => invoke("github_workflows", args),
  githubRuns: (args: {
    target: GitHubTarget;
    pageNumber: number;
    branch: string;
    status: string;
    workflowId: number | null;
  }): Promise<GitHubRunPage> => invoke("github_runs", args),
  githubRunDetail: (args: { target: GitHubTarget; runId: number }): Promise<GitHubRunDetail> =>
    invoke("github_run_detail", args),
  githubRunAction: (args: {
    target: GitHubTarget;
    action: string;
    runId: number | null;
    workflowId: number | null;
    reference: string | null;
    inputs: Record<string, string> | null;
  }): Promise<void> => invoke("github_run_action", args),
  githubJobAction: (args: { target: GitHubTarget; action: string; jobId: number }): Promise<void> =>
    invoke("github_job_action", args),
  githubJobLog: (args: { target: GitHubTarget; jobId: number }): Promise<JobLog> => invoke("github_job_log", args),
  requestNotificationPermission: (): Promise<void> => invoke("request_notification_permission"),
  sendDesktopNotification: (args: { title: string; body: string; urgency: "critical" | "normal" }): Promise<void> =>
    invoke("send_desktop_notification", args),
};

export default pipelinesApi;
