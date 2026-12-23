import { useEffect, useMemo, useRef, useState } from "react";
import gitApi from "@/core/services/git.api";
import repositoriesApi from "../services/api";
import type { Repository } from "../utils/repository-session";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { cloneName, parseCloneUrlBadge, recentParentFolders, type ActiveCloneJob } from "../utils/clone-helpers";
import "./CloneForm.css";
import type { CloneDraft, DestinationCheck, StartCloneParams } from "../types/repositories.types";
import { CloneProgress } from "./CloneProgress";
import { CloneLocationFields } from "./CloneLocationFields";
import { CloneDestinationPreview } from "./CloneDestinationPreview";
import { CloneAdvancedOptions } from "./CloneAdvancedOptions";

const EMPTY_DRAFT: CloneDraft = {
  url: "",
  parent: "",
  name: "",
  branch: "",
  shallow: false,
  recurseSubmodules: false,
  initBranch: "main",
};

export default function CloneForm({
  mode = "clone",
  initialUrl = "",
  desktop,
  busy = false,
  recentPaths = [],
  activeClone = null,
  draft: externalDraft,
  onDraftChange: externalOnDraftChange,
  error = "",
  onClearError,
  onStartClone,
  onCancelClone,
  onContinueInBackground = null,
  onBack,
  onOpen,
}: {
  mode?: "clone" | "init";
  initialUrl?: string;
  desktop: boolean;
  busy?: boolean;
  onBusyChange?: (busy: boolean) => void;
  recentPaths?: string[];
  activeClone?: ActiveCloneJob | null;
  draft?: CloneDraft;
  onDraftChange?: (updater: (current: CloneDraft) => CloneDraft) => void;
  error?: string;
  onClearError?: () => void;
  onStartClone?: (params: StartCloneParams) => void;
  onCancelClone?: () => void;
  onContinueInBackground?: (() => void) | null;
  onBack?: () => void;
  onOpen: (repository: Repository) => void;
}) {
  const { t, message } = useI18n();
  const [internalDraft, setInternalDraft] = useState<CloneDraft>(() => ({
    ...EMPTY_DRAFT,
    url: initialUrl,
    name: cloneName(initialUrl),
  }));
  const draft = externalDraft ?? internalDraft;
  const onDraftChange = externalOnDraftChange ?? setInternalDraft;
  const clearError = onClearError ?? (() => {});
  const [browsing, setBrowsing] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [initError, setInitError] = useState("");
  const [destCheck, setDestCheck] = useState<DestinationCheck | null>(null);
  const [showLog, setShowLog] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const logRef = useRef<HTMLDivElement>(null);

  const savedParent = useMemo(() => {
    try {
      return localStorage.getItem("forktail.lastCloneParent");
    } catch {
      return null;
    }
  }, []);
  const parentSuggestions = useMemo(() => recentParentFolders(recentPaths, savedParent, 4), [recentPaths, savedParent]);

  // Pre-fill destination folder from last used or most recent repo parent when empty.
  useEffect(() => {
    if (!draft.parent && parentSuggestions.length > 0) {
      onDraftChange((current) => (current.parent ? current : { ...current, parent: parentSuggestions[0] }));
    }
  }, [draft.parent, parentSuggestions, onDraftChange]);

  // Live elapsed timer during active clone.
  useEffect(() => {
    if (!activeClone) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, [activeClone?.id]);

  // Auto-scroll Git output console to newest line.
  useEffect(() => {
    if (showLog && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [showLog, activeClone?.logs.length, activeClone?.detail]);

  // Debounced destination availability check before submitting.
  useEffect(() => {
    if (!desktop || (mode === "clone" && activeClone)) {
      setDestCheck(null);
      return;
    }
    const parent = draft.parent.trim();
    const name = draft.name.trim();
    if (!parent || !name) {
      setDestCheck(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void repositoriesApi
        .checkDestination({ parent, name })
        .then((result) => {
          if (!cancelled) setDestCheck(result);
        })
        .catch(() => {
          if (!cancelled) setDestCheck(null);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [desktop, mode, activeClone, draft.parent, draft.name]);

  async function browse() {
    if (browsing || !desktop) return;
    setBrowsing(true);
    clearError();
    setInitError("");
    try {
      const path = await gitApi.selectDirectory({ defaultPath: draft.parent || null });
      if (path) onDraftChange((current) => ({ ...current, parent: path }));
    } catch (cause) {
      setInitError(String(cause));
    } finally {
      setBrowsing(false);
    }
  }

  // Active live progress view when a clone is running in Clone mode.
  if (mode === "clone" && activeClone) {
    const phaseKey = `clone.phase.${activeClone.phase}`;
    const stats = [
      activeClone.percent !== null ? `${activeClone.percent}%` : null,
      activeClone.received,
      activeClone.speed,
    ]
      .filter(Boolean)
      .join(" · ");
    const showLiveLine = activeClone.detail && activeClone.logs[activeClone.logs.length - 1] !== activeClone.detail;

    return (
      <CloneProgress
        activeClone={activeClone}
        now={now}
        phaseKey={phaseKey}
        stats={stats}
        showLog={showLog}
        setShowLog={setShowLog}
        logRef={logRef}
        showLiveLine={showLiveLine}
        onCancelClone={onCancelClone}
        onContinueInBackground={onContinueInBackground}
      />
    );
  }

  const badge = mode === "clone" ? parseCloneUrlBadge(draft.url) : null;
  const destBlocked = destCheck?.status === "exists" || destCheck?.status === "invalidName";
  const destClass =
    destCheck?.status === "exists" || destCheck?.status === "invalidName"
      ? " is-error"
      : destCheck?.status === "parentMissing"
        ? " is-warning"
        : "";
  const filled =
    Boolean(draft.parent.trim()) &&
    Boolean(draft.name.trim()) &&
    Boolean(mode === "init" ? draft.initBranch.trim() : draft.url.trim());
  const available = desktop && !busy && !initializing && !browsing && !destBlocked;
  const canSubmit = available && filled;
  const visibleError = mode === "clone" ? error || initError : initError;
  const normalizedParent = draft.parent.trim().replace(/[\\/]+$/, "");

  return (
    <div className="clone-shell">
      <form
        className="clone-form"
        aria-busy={busy || initializing}
        onSubmit={async (event) => {
          event.preventDefault();
          if (!canSubmit) return;
          clearError();
          setInitError("");
          if (mode === "clone") {
            onStartClone?.({
              url: draft.url.trim(),
              parent: draft.parent.trim(),
              name: draft.name.trim(),
              branch: draft.branch.trim() || undefined,
              depth: draft.shallow ? 1 : undefined,
              recurseSubmodules: draft.recurseSubmodules,
            });
            return;
          }
          setInitializing(true);
          try {
            try {
              localStorage.setItem("forktail.lastCloneParent", draft.parent.trim());
            } catch {
              /* ignore */
            }
            const repository = await repositoriesApi.init({
              parent: draft.parent.trim(),
              name: draft.name.trim(),
              branch: draft.initBranch.trim(),
            });
            onOpen(repository);
          } catch (cause) {
            setInitError(String(cause));
          } finally {
            setInitializing(false);
          }
        }}
      >
        <div className="clone-card">
          <fieldset disabled={busy || initializing || !desktop}>
            {mode === "clone" && (
              <div className="clone-field">
                <div className="clone-field-head">
                  <label htmlFor="clone-url">{t("clone.repositoryUrl")}</label>
                  {badge && (
                    <span className="clone-protocol-badge">
                      <span className="clone-protocol-dot" aria-hidden="true" />
                      {badge.host ? `${badge.protocol} · ${badge.host}` : badge.protocol}
                    </span>
                  )}
                </div>
                <input
                  id="clone-url"
                  type="text"
                  required
                  autoFocus
                  value={draft.url}
                  placeholder="https://… / ssh://git@… / git@…"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => {
                    const next = event.target.value;
                    clearError();
                    onDraftChange((current) => {
                      const shouldSyncName = !current.name || current.name === cloneName(current.url);
                      return {
                        ...current,
                        url: next,
                        name: shouldSyncName ? cloneName(next) : current.name,
                      };
                    });
                  }}
                />
              </div>
            )}

            <CloneLocationFields
              draft={draft}
              clearError={clearError}
              onDraftChange={onDraftChange}
              browsing={browsing}
              desktop={desktop}
              browse={browse}
              parentSuggestions={parentSuggestions}
              normalizedParent={normalizedParent}
              mode={mode}
            />

            {mode === "init" && (
              <div className="clone-field">
                <label htmlFor="init-branch">{t("init.initialBranch")}</label>
                <input
                  id="init-branch"
                  type="text"
                  required
                  value={draft.initBranch}
                  onChange={(event) => onDraftChange((current) => ({ ...current, initBranch: event.target.value }))}
                  autoComplete="off"
                  spellCheck={false}
                />
                <p className="hint" style={{ marginTop: 2 }}>
                  {t("init.description")}
                </p>
              </div>
            )}

            <CloneDestinationPreview
              destClass={destClass}
              normalizedParent={normalizedParent}
              draft={draft}
              mode={mode}
              destCheck={destCheck}
            />

            {mode === "clone" && <CloneAdvancedOptions draft={draft} onDraftChange={onDraftChange} />}

            <div className="clone-footer">
              <span className="clone-footer-note">{t("clone.opensInNewTab")}</span>
              <div className="clone-footer-actions">
                <button type="button" onClick={onBack}>
                  {t("common.cancel")}
                </button>
                <button
                  className="primary"
                  type="submit"
                  disabled={!available}
                  aria-disabled={!filled}
                  title={filled ? undefined : t("common.fillRequired")}
                >
                  <Icon name={mode === "init" ? "file-plus" : "arrow-down-to-line"} size={14} />
                  {mode === "init"
                    ? initializing
                      ? t("init.initializing")
                      : t("init.createRepository")
                    : t("clone.title")}
                </button>
              </div>
            </div>
          </fieldset>
        </div>
        {visibleError && (
          <p className="error" role="alert">
            {message(visibleError)}
          </p>
        )}
      </form>
    </div>
  );
}
