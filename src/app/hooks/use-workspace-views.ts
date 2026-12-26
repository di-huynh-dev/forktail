import { type MouseEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { setPipelinesViewVisible, usePipelineWatches } from "@/pages/pipelines/services/gitlab-notifications";
import type { WorkflowDefinition, WorkflowRunSnapshot } from "@/pages/workflows/utils/workflows";
import workflowsApi from "@/pages/workflows/services/api";
import type { PipelineJumpTarget } from "@/pages/pipelines/types/pipelines.types";
import { useExternalPushDiscovery } from "@/pages/pipelines/hooks/use-external-push-discovery";

export function useWorkspaceViews({
  repositoryPath,
  active,
  pipelineJump,
  bare,
  refreshRevision,
  workspace,
}: {
  repositoryPath: string;
  active: boolean;
  pipelineJump: PipelineJumpTarget | null;
  bare: boolean;
  refreshRevision: number;
  workspace: RefObject<HTMLDivElement | null>;
}) {
  const [pipelinesOpen, setPipelinesOpen] = useState(false);
  useExternalPushDiscovery(repositoryPath);
  const pipelineWatches = usePipelineWatches();
  const repoUnreadPipelineAlerts = pipelineWatches.unreadByRepo[repositoryPath] ?? [];
  const hasFailedPipelineAlert = repoUnreadPipelineAlerts.some((alert) => alert.outcome === "failed");
  const hasPassedPipelineAlert = repoUnreadPipelineAlerts.some((alert) => alert.outcome === "success");
  const hasWatchedPipeline = pipelineWatches.watched.some((entry) => entry.repositoryPath === repositoryPath);
  useEffect(() => {
    setPipelinesViewVisible(repositoryPath, pipelinesOpen && active);
    return () => setPipelinesViewVisible(repositoryPath, false);
  }, [repositoryPath, pipelinesOpen, active]);
  useEffect(() => {
    if (!pipelineJump) return;
    setWorkflowsOpen(false);
    setSecurityOpen(false);
    setPipelinesOpen(true);
  }, [pipelineJump]);
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const [workflowList, setWorkflowList] = useState<WorkflowDefinition[]>([]);
  const [launchWorkflowId, setLaunchWorkflowId] = useState<string | null>(null);
  const [activeWorkflowRun, setActiveWorkflowRun] = useState<WorkflowRunSnapshot | null>(null);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [securityScanning, setSecurityScanning] = useState(false);
  const quickRunMenu = useRef<HTMLDetailsElement>(null);
  const overlayOpen = pipelinesOpen || workflowsOpen || securityOpen;
  useEffect(() => {
    if (bare) return;
    let cancelled = false;
    void Promise.all([
      workflowsApi.list({ path: repositoryPath }).catch(() => []),
      workflowsApi.activeRun({ path: repositoryPath }).catch(() => null),
    ]).then(([list, activeRun]) => {
      if (cancelled) return;
      setWorkflowList(list);
      setActiveWorkflowRun(activeRun);
    });
    return () => {
      cancelled = true;
    };
  }, [repositoryPath, bare, refreshRevision]);
  function showPipelines() {
    setWorkflowsOpen(false);
    setSecurityOpen(false);
    setPipelinesOpen((value) => !value);
  }
  function showWorkflows() {
    setPipelinesOpen(false);
    setSecurityOpen(false);
    setWorkflowsOpen((value) => !value);
  }
  function showSecurity() {
    setPipelinesOpen(false);
    setWorkflowsOpen(false);
    setSecurityOpen((value) => !value);
  }
  function openWorkflowRun(id: string) {
    setPipelinesOpen(false);
    setSecurityOpen(false);
    setWorkflowsOpen(true);
    setLaunchWorkflowId(id);
  }
  // Another activity bar view goes back to the graph; a view that is already open stays open.
  function leavePipelines(event: MouseEvent<HTMLElement>) {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-view]");
    if (!overlayOpen || !button) return;
    setPipelinesOpen(false);
    setWorkflowsOpen(false);
    setSecurityOpen(false);
    if (button.dataset.open === "true") event.stopPropagation();
  }
  const closePipelines = useCallback(() => {
    setPipelinesOpen(false);
    requestAnimationFrame(() =>
      workspace.current?.querySelector<HTMLElement>(".graph-scroll")?.focus({ preventScroll: true }),
    );
  }, []);
  const closeWorkflows = useCallback(() => {
    setWorkflowsOpen(false);
    requestAnimationFrame(() =>
      workspace.current?.querySelector<HTMLElement>(".graph-scroll")?.focus({ preventScroll: true }),
    );
  }, []);
  const closeSecurity = useCallback(() => {
    setSecurityOpen(false);
    requestAnimationFrame(() =>
      workspace.current?.querySelector<HTMLElement>(".graph-scroll")?.focus({ preventScroll: true }),
    );
  }, [workspace]);
  return {
    pipelinesOpen,
    setPipelinesOpen,
    hasFailedPipelineAlert,
    hasPassedPipelineAlert,
    hasWatchedPipeline,
    workflowsOpen,
    setWorkflowsOpen,
    workflowList,
    setWorkflowList,
    launchWorkflowId,
    setLaunchWorkflowId,
    activeWorkflowRun,
    setActiveWorkflowRun,
    securityOpen,
    securityScanning,
    setSecurityScanning,
    quickRunMenu,
    overlayOpen,
    showPipelines,
    showWorkflows,
    showSecurity,
    openWorkflowRun,
    leavePipelines,
    closePipelines,
    closeWorkflows,
    closeSecurity,
  };
}
