import { type Dispatch, type SetStateAction, useRef, useState } from "react";
import type { CloneDraft, StartCloneParams } from "@/pages/repositories/types/repositories.types";
import {
  applyCloneProgress,
  type ActiveCloneJob,
  type CloneProgressEvent,
} from "@/pages/repositories/utils/clone-helpers";
import { Channel } from "@/libs/tauri/tauri-core";
import repositoriesApi from "@/pages/repositories/services/api";
import {
  activateRepositoryTab,
  rememberRepository,
  type RecentRepository,
  type Repository,
  type RepositoryTabsState,
} from "@/pages/repositories/utils/repository-session";
import { showToast } from "@/core/components/feedback/Toasts";
import { useI18n } from "@/core/i18n/i18n";

export function useCloneJob({
  showOpen,
  onWorkspace,
  openMode,
  session,
  desktop,
  acceptRepository,
  setSession,
  setRecent,
  setShowOpen,
  setPath,
  setOpenMode,
}: {
  showOpen: boolean;
  onWorkspace: boolean;
  openMode: "open" | "clone" | "init";
  session: RepositoryTabsState;
  desktop: boolean;
  acceptRepository: (result: Repository, requestedPath?: string) => void;
  setSession: Dispatch<SetStateAction<RepositoryTabsState>>;
  setRecent: Dispatch<SetStateAction<RecentRepository[]>>;
  setShowOpen: Dispatch<SetStateAction<boolean>>;
  setPath: Dispatch<SetStateAction<string>>;
  setOpenMode: Dispatch<SetStateAction<"open" | "clone" | "init">>;
}) {
  const { t, message } = useI18n();
  const [cloneDraft, setCloneDraft] = useState<CloneDraft>({
    url: "",
    parent: "",
    name: "",
    branch: "",
    shallow: false,
    recurseSubmodules: false,
    initBranch: "main",
  });
  const [activeClone, setActiveClone] = useState<ActiveCloneJob | null>(null);
  const [cloneError, setCloneError] = useState("");
  const activeCloneRef = useRef<ActiveCloneJob | null>(null);
  activeCloneRef.current = activeClone;
  const showOpenRef = useRef(showOpen);
  showOpenRef.current = showOpen;
  const onWorkspaceRef = useRef(onWorkspace);
  onWorkspaceRef.current = onWorkspace;
  const openModeRef = useRef(openMode);
  openModeRef.current = openMode;
  const tabsCountRef = useRef(0);
  tabsCountRef.current = session.tabs.length;

  async function startClone(params: StartCloneParams) {
    if (activeCloneRef.current || !desktop) return;
    try {
      localStorage.setItem("forktail.lastCloneParent", params.parent);
    } catch {
      /* ignore */
    }
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `clone-${Date.now()}`;
    const destination = `${params.parent.replace(/[\\/]+$/, "")}/${params.name}`;
    const initialJob: ActiveCloneJob = {
      id,
      url: params.url,
      parent: params.parent,
      name: params.name,
      destination,
      startedAt: Date.now(),
      phase: "connecting",
      percent: null,
      received: null,
      speed: null,
      detail: "",
      logs: [],
      reachedPhaseOrder: 0,
      cancelling: false,
    };
    setCloneError("");
    setActiveClone(initialJob);
    const onProgress = new Channel<CloneProgressEvent>();
    onProgress.onmessage = (event) => {
      setActiveClone((current) => (current && current.id === id ? applyCloneProgress(current, event) : current));
    };
    try {
      const result = await repositoriesApi.clone({
        url: params.url,
        parent: params.parent,
        name: params.name,
        options: {
          branch: params.branch ?? null,
          depth: params.depth ?? null,
          recurseSubmodules: params.recurseSubmodules,
        },
        cloneId: id,
        onProgress,
      });
      setActiveClone(null);
      setCloneDraft((current) => ({ ...current, url: "", name: "", branch: "" }));
      const watchingClone =
        (showOpenRef.current && openModeRef.current === "clone") ||
        (tabsCountRef.current === 0 && !onWorkspaceRef.current);
      if (watchingClone) {
        acceptRepository(result);
      } else {
        setSession((current) =>
          current.tabs.some((tab) => tab.repository.path === result.path)
            ? current
            : {
                tabs: [...current.tabs, { repository: result, revision: 0 }],
                activePath: current.activePath ?? result.path,
              },
        );
        setRecent((current) => rememberRepository(current, result));
        showToast({
          text: t("clone.completed", { name: result.name }),
          action: {
            label: "common.open",
            run: () => {
              setSession((current) => activateRepositoryTab(current, result.path));
              setShowOpen(false);
              setPath(result.path);
            },
          },
        });
      }
    } catch (cause) {
      const text = String(cause);
      setActiveClone(null);
      if (text.includes("clone.error.cancelled")) {
        showToast({ text: t("clone.cancelled") });
        return;
      }
      setCloneError(text);
      if (!showOpenRef.current || openModeRef.current !== "clone") {
        showToast({
          error: true,
          title: t("clone.failedInBackground", { name: params.name }),
          text: message(text),
          action: {
            label: "clone.viewDetails",
            run: () => {
              setOpenMode("clone");
              setShowOpen(true);
            },
          },
        });
      }
    }
  }

  function cancelActiveClone() {
    const job = activeCloneRef.current;
    if (!job || job.cancelling) return;
    setActiveClone((current) => (current && current.id === job.id ? { ...current, cancelling: true } : current));
    void repositoriesApi.cancelClone({ cloneId: job.id }).catch(() => {});
  }
  return {
    cloneDraft,
    setCloneDraft,
    activeClone,
    cloneError,
    setCloneError,
    activeCloneRef,
    startClone,
    cancelActiveClone,
  };
}
