import { invoke } from "@/libs/tauri/tauri-core";
import type { PreflightReport, WorkflowDefinition, WorkflowRunSnapshot } from "../utils/workflows";

const workflowsApi = {
  list: (args: { path: string }): Promise<WorkflowDefinition[]> => invoke("workflows_list", args),
  save: (args: { path: string; workflow: WorkflowDefinition }): Promise<WorkflowDefinition> =>
    invoke("workflows_save", args),
  remove: (args: { path: string; workflowId: string }): Promise<void> => invoke("workflows_delete", args),
  activeRun: (args: { path: string }): Promise<WorkflowRunSnapshot | null> => invoke("workflows_active_run", args),
  clearRun: (args: { path: string }): Promise<void> => invoke("workflows_clear_run", args),
  preflight: (args: { path: string; workflowId: string; tagOverride: string | null }): Promise<PreflightReport> =>
    invoke("workflows_preflight", args),
  run: (args: {
    path: string;
    workflowId: string;
    tagOverride: string | null;
    trustCommands: boolean;
  }): Promise<WorkflowRunSnapshot> => invoke("workflows_run", args),
  resume: (args: { path: string }): Promise<WorkflowRunSnapshot> => invoke("workflows_resume", args),
  retryStep: (args: { path: string }): Promise<WorkflowRunSnapshot> => invoke("workflows_retry_step", args),
  abort: (args: { path: string }): Promise<WorkflowRunSnapshot> => invoke("workflows_abort", args),
};

export default workflowsApi;
