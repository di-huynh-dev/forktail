import { useCallback, useEffect, useMemo, useState } from "react";
import type { PanelMode } from "../types/workflows.types";
import {
  buildWorkflowTemplate,
  createEmptyStep,
  type PreflightReport,
  type WorkflowDefinition,
  type WorkflowRunSnapshot,
  type WorkflowScope,
  type WorkflowStep,
  type WorkflowStepType,
  type WorkflowTemplateKey,
  validateWorkflowDraft,
} from "../utils/workflows";
import workflowsApi from "../services/api";
import { showToast } from "@/core/components/feedback/Toasts";
import { listen } from "@tauri-apps/api/event";
import { useI18n } from "@/core/i18n/i18n";
import type { GitRef } from "@/core/types/git.types";

export function useWorkflowsPanel({
  refs,
  repositoryPath,
  onWorkflowsChange,
  onRunStateChange,
  visible,
  onRefresh,
  onClose,
  launchWorkflowId,
  onLaunchHandled,
  branch,
}: {
  refs: GitRef[];
  repositoryPath: string;
  onWorkflowsChange: ((workflows: WorkflowDefinition[]) => void) | undefined;
  onRunStateChange: ((snapshot: WorkflowRunSnapshot | null) => void) | undefined;
  visible: boolean;
  onRefresh: () => void;
  onClose: () => void;
  launchWorkflowId: string | null;
  onLaunchHandled: (() => void) | undefined;
  branch: string | null;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<PanelMode>("list");
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [loading, setLoading] = useState(false);

  // Builder state
  const [draft, setDraft] = useState<WorkflowDefinition | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Pre-flight & Runner state
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [commandsApproved, setCommandsApproved] = useState(false);
  const [runSnapshot, setRunSnapshot] = useState<WorkflowRunSnapshot | null>(null);
  const [runBusy, setRunBusy] = useState(false);

  const branchNames = useMemo(() => {
    const names = new Set<string>();
    for (const ref of refs) {
      if (ref.kind === "local") names.add(ref.name);
      else if (ref.kind === "remote" && !ref.name.endsWith("/HEAD")) {
        const idx = ref.name.indexOf("/");
        if (idx > 0) names.add(ref.name.slice(idx + 1));
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [refs]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [list, active] = await Promise.all([
        workflowsApi.list({ path: repositoryPath }),
        workflowsApi.activeRun({ path: repositoryPath }),
      ]);
      setWorkflows(list);
      onWorkflowsChange?.(list);
      setRunSnapshot(active);
      onRunStateChange?.(active);
    } catch (err) {
      showToast({ error: true, text: String(err) });
    } finally {
      setLoading(false);
    }
  }, [repositoryPath, onWorkflowsChange, onRunStateChange]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (visible) void loadAll();
  }, [visible, loadAll]);

  // Listen to live step progress events from Rust
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void listen<WorkflowRunSnapshot>("workflow:progress", (event) => {
      const snap = event.payload;
      if (!snap || snap.repoPath !== repositoryPath) return;
      setRunSnapshot(snap);
      onRunStateChange?.(snap);
      if (snap.status === "completed" || snap.status === "aborted" || snap.status === "pausedConflict") {
        onRefresh();
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [repositoryPath, onRefresh, onRunStateChange]);

  // Escape closes back one level (runner/builder -> list -> close panel)
  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (mode !== "list") {
        setMode("list");
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, mode, onClose]);

  const openPreflight = useCallback(
    async (workflowId: string, overrideTag?: string) => {
      setSelectedWorkflowId(workflowId);
      setMode("runner");
      setPreflight(null);
      setPreflightError(null);
      setPreflightLoading(true);
      setCommandsApproved(false);
      // Clear any previous finished run so we enter pre-flight cleanly
      if (
        runSnapshot &&
        (runSnapshot.status === "completed" || runSnapshot.status === "aborted" || runSnapshot.status === "failed")
      ) {
        await workflowsApi.clearRun({ path: repositoryPath }).catch(() => {});
        setRunSnapshot(null);
        onRunStateChange?.(null);
      }
      try {
        const report = await workflowsApi.preflight({
          path: repositoryPath,
          workflowId,
          tagOverride: overrideTag ?? null,
        });
        setPreflight(report);
        setTagInput(report.defaultTag);
      } catch (err) {
        setPreflightError(String(err));
      } finally {
        setPreflightLoading(false);
      }
    },
    [repositoryPath, runSnapshot, onRunStateChange],
  );

  // Triggered from Command Palette or Header Quick-Run
  useEffect(() => {
    if (!visible || !launchWorkflowId) return;
    void openPreflight(launchWorkflowId);
    onLaunchHandled?.();
  }, [visible, launchWorkflowId, openPreflight, onLaunchHandled]);

  function openNewWorkflow(template?: WorkflowTemplateKey) {
    const next = template
      ? buildWorkflowTemplate(template, template === "quick-tag" ? "global" : "repo")
      : {
          id: `wf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: "",
          description: null,
          scope: "repo" as WorkflowScope,
          repoPath: null,
          favorite: false,
          steps: [createEmptyStep("promote", branch)],
          guardrails: { autoStash: true, restoreBranch: true },
        };
    setDraft(next);
    setDraftError(null);
    setMode("builder");
  }

  function openEditWorkflow(wf: WorkflowDefinition) {
    setDraft(JSON.parse(JSON.stringify(wf)) as WorkflowDefinition);
    setDraftError(null);
    setMode("builder");
  }

  async function saveDraft(andRun = false) {
    if (!draft) return;
    const issue = validateWorkflowDraft(draft);
    if (issue) {
      setDraftError(t(`workflows.validation.${issue}`));
      return;
    }
    setSaving(true);
    setDraftError(null);
    try {
      const saved = await workflowsApi.save({
        path: repositoryPath,
        workflow: draft,
      });
      await loadAll();
      showToast({ text: t("workflows.saved", { name: saved.name }) });
      if (andRun) {
        await openPreflight(saved.id);
      } else {
        setMode("list");
      }
    } catch (err) {
      setDraftError(String(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleFavorite(wf: WorkflowDefinition) {
    try {
      await workflowsApi.save({
        path: repositoryPath,
        workflow: { ...wf, favorite: !wf.favorite },
      });
      await loadAll();
    } catch (err) {
      showToast({ error: true, text: String(err) });
    }
  }

  async function removeWorkflow(wf: WorkflowDefinition) {
    try {
      await workflowsApi.remove({ path: repositoryPath, workflowId: wf.id });
      await loadAll();
      showToast({ text: t("workflows.deleted", { name: wf.name }) });
    } catch (err) {
      showToast({ error: true, text: String(err) });
    }
  }

  async function applyRun(command: () => Promise<WorkflowRunSnapshot>) {
    setRunBusy(true);
    try {
      const snap = await command();
      setRunSnapshot(snap);
      onRunStateChange?.(snap);
      await loadAll();
      onRefresh();
    } catch (err) {
      showToast({ error: true, text: String(err) });
    } finally {
      setRunBusy(false);
    }
  }

  async function startExecution() {
    if (!selectedWorkflowId) return;
    await applyRun(() =>
      workflowsApi.run({
        path: repositoryPath,
        workflowId: selectedWorkflowId,
        tagOverride: preflight?.needsTagInput ? tagInput.trim() || null : null,
        trustCommands: commandsApproved,
      }),
    );
  }

  const resumePaused = () => applyRun(() => workflowsApi.resume({ path: repositoryPath }));
  const retryFailed = () => applyRun(() => workflowsApi.retryStep({ path: repositoryPath }));
  const abortActive = () => applyRun(() => workflowsApi.abort({ path: repositoryPath }));

  function updateStep(index: number, next: WorkflowStep) {
    if (!draft) return;
    const steps = [...draft.steps];
    steps[index] = next;
    setDraft({ ...draft, steps });
  }

  function addStep(type: WorkflowStepType) {
    if (!draft) return;
    setDraft({ ...draft, steps: [...draft.steps, createEmptyStep(type, branch)] });
  }

  function removeStep(index: number) {
    if (!draft) return;
    setDraft({ ...draft, steps: draft.steps.filter((_, i) => i !== index) });
  }

  const showingLiveRun =
    mode === "runner" &&
    runSnapshot !== null &&
    (selectedWorkflowId === null || runSnapshot.workflowId === selectedWorkflowId);

  const canLaunch =
    !preflightLoading &&
    !preflightError &&
    !runBusy &&
    preflight !== null &&
    (preflight.untrustedCommands.length === 0 || commandsApproved);
  return {
    mode,
    setMode,
    workflows,
    loading,
    draft,
    setDraft,
    draftError,
    saving,
    setSelectedWorkflowId,
    preflight,
    preflightLoading,
    preflightError,
    tagInput,
    setTagInput,
    commandsApproved,
    setCommandsApproved,
    runSnapshot,
    runBusy,
    branchNames,
    openPreflight,
    openNewWorkflow,
    openEditWorkflow,
    saveDraft,
    toggleFavorite,
    removeWorkflow,
    startExecution,
    resumePaused,
    retryFailed,
    abortActive,
    updateStep,
    addStep,
    removeStep,
    showingLiveRun,
    canLaunch,
  };
}
