import { usePull } from "../hooks/use-pull";
import { useI18n } from "@/core/i18n/i18n";
import { useEffect, useId, useRef, useState } from "react";
import branchesApi from "../services/api";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { showToast } from "@/core/components/feedback/Toasts";
import { gitPreferences } from "@/core/preferences/git-preferences";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./PushButton.css";
import "./SyncSetup.css";
import type { PushInfo } from "../types/branches.types";
import { ForcePushDialog, PushRejectedDialog, integrationMode, type ForcePush, type RejectedPush } from "./PushDialogs";

const targetFor = (info: PushInfo, remote: string) =>
  info.upstreamRemote === remote ? (info.upstreamBranch ?? info.branch) : info.branch;

export function configuredDestination(info: PushInfo) {
  return info.defaultRemote &&
    info.defaultRemote === info.upstreamRemote &&
    info.upstreamBranch &&
    info.remotes.includes(info.defaultRemote)
    ? { remote: info.defaultRemote, branch: info.upstreamBranch }
    : null;
}

// Porcelain status flags are not translated, so a rejected update is recognisable in any locale.
const rejectedByRemoteWork = /\[rejected\] \((non-fast-forward|fetch first)\)/;

export default function PushButton({
  count,
  published,
  repositoryPath,
  refreshRevision,
  onRefresh,
  onConflicts,
  onPushed,
  setupOpen,
  onSetupChange,
  operation,
  busy,
  onBusyChange,
}: {
  count?: number;
  published?: number;
  repositoryPath: string;
  refreshRevision: number;
  onRefresh: () => void;
  onConflicts?: () => void;
  onPushed?: (push: { text: string; remote: string; branch: string; changed: boolean }) => void;
  setupOpen: boolean;
  onSetupChange: (open: boolean) => void;
  operation: { current: boolean };
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t } = useI18n();
  const { runPull, pullDialog } = usePull(repositoryPath);
  const pushId = useId();
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const remoteSelect = useRef<HTMLSelectElement>(null);
  const setup = useRef<HTMLFormElement>(null);
  const request = useRef(0);
  const [info, setInfo] = useState<PushInfo | null>(null);
  const [remote, setRemote] = useState("");
  const [targetBranch, setTargetBranch] = useState("");
  const [setUpstream, setSetUpstream] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [forcePush, setForcePush] = useState<ForcePush | null>(null);
  const [rejected, setRejected] = useState<RejectedPush | null>(null);
  const destination = info && configuredDestination(info);
  const destinationTitle = destination
    ? t("push.toRemoteBranch", { remote: destination.remote, branch: destination.branch })
    : t("push.chooseDestination");
  // Merging an already pushed branch inflates the count; say how many commits the remote already has.
  const pushTitle =
    count && published
      ? `${destinationTitle}\n${t("push.commitsToPush", { count })}, ${t("push.alreadyOnRemote", { count: published })}`
      : destinationTitle;

  useEffect(() => {
    if (operation.current) return;
    let active = true;
    setLoading(true);
    branchesApi
      .pushInfo({ path: repositoryPath })
      .then((result) => {
        if (active && !operation.current) setInfo(result);
      })
      .catch(() => {
        if (active && !operation.current) setInfo(null);
      })
      .finally(() => {
        if (active && !operation.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, refreshRevision]);
  useEffect(
    () => () => {
      ++request.current;
    },
    [],
  );
  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(""), 6000);
    return () => window.clearTimeout(timeout);
  }, [message]);
  useEffect(() => {
    if (setupOpen) (remoteSelect.current ?? setup.current)?.focus();
  }, [setupOpen]);
  useEffect(() => {
    if (!setupOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (operation.current) return;
      if (event.target instanceof Node && !control.current?.contains(event.target)) onSetupChange(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [setupOpen, operation, onSetupChange]);

  function closeSetup() {
    onSetupChange(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  useEffect(() => {
    if (message) {
      showToast({ text: message });
      setMessage("");
    }
  }, [message]);
  useEffect(() => {
    if (error) {
      showToast({ error: true, title: t("push.failed"), text: error });
      setError("");
    }
  }, [error, t]);
  const announce = (completed: string, changed: boolean, remoteName: string, branch: string) => {
    const text = changed ? completed : t("push.nothingNew", { remote: remoteName, target: branch });
    if (onPushed) onPushed({ text, remote: remoteName, branch, changed });
    else setMessage(text);
  };
  async function send(source: PushInfo, selectedRemote: string, target: string, upstream: boolean) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const changed = await branchesApi.push({
        path: repositoryPath,
        branch: source.branch,
        remote: selectedRemote,
        targetBranch: target,
        setUpstream: upstream,
        skipHooks: gitPreferences().skipHooks,
      });
      announce(
        t("push.completed", { branch: source.branch, remote: selectedRemote, target }),
        changed,
        selectedRemote,
        target,
      );
      closeSetup();
    } catch (cause) {
      const text = String(cause);
      // The remote has work this branch lacks: show whose, fetched now, instead of git's hints.
      const rejection = rejectedByRemoteWork.test(text)
        ? await branchesApi
            .pushRejection({ path: repositoryPath, remote: selectedRemote, targetBranch: target, refresh: true })
            .catch(() => null)
        : null;
      if (rejection?.expected && rejection.incoming > 0)
        setRejected({
          source,
          remote: selectedRemote,
          target,
          upstream,
          ...rejection,
          expected: rejection.expected,
          detail: text,
        });
      else setError(text);
    } finally {
      setPending(false);
    }
  }

  async function integrateAndPush(request: RejectedPush) {
    if (operation.current) return;
    operation.current = true;
    onBusyChange(true);
    setPending(true);
    let integrated = false;
    try {
      const result = await runPull({
        branch: request.source.branch,
        remote: request.remote,
        targetBranch: request.target,
        mode: integrationMode(),
      });
      if (result) setRejected(null);
      if (result?.status === "conflicts") {
        showToast({
          error: true,
          title: t("pull.stoppedByConflicts"),
          text: result.message,
          action: onConflicts && { label: "pull.showConflictedFiles", run: onConflicts },
        });
        onConflicts?.();
      } else integrated = result?.status === "completed";
    } catch (cause) {
      setRejected(null);
      setError(String(cause));
    } finally {
      setPending(false);
    }
    try {
      if (integrated) await send(request.source, request.remote, request.target, request.upstream);
    } finally {
      operation.current = false;
      onBusyChange(false);
      onRefresh();
    }
  }

  async function confirmForcePush(request: ForcePush) {
    if (operation.current) return;
    operation.current = true;
    onBusyChange(true);
    setPending(true);
    try {
      const changed = await branchesApi.forcePush({
        path: repositoryPath,
        branch: request.source.branch,
        remote: request.remote,
        targetBranch: request.target,
        setUpstream: request.upstream,
        expected: request.expected,
        confirmed: true,
        skipHooks: gitPreferences().skipHooks,
      });
      announce(
        t("push.force.completed", { branch: request.source.branch, remote: request.remote, target: request.target }),
        changed,
        request.remote,
        request.target,
      );
      closeSetup();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setForcePush(null);
      setPending(false);
      operation.current = false;
      onBusyChange(false);
      onRefresh();
    }
  }

  async function start(chooseDestination: boolean) {
    if (operation.current) return;
    operation.current = true;
    onBusyChange(true);
    const id = ++request.current;
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const result = await branchesApi.pushInfo({ path: repositoryPath });
      if (id !== request.current) return;
      setInfo(result);
      const current = configuredDestination(result);
      // If the branch or destination changed, make it visible before pushing.
      if (
        !chooseDestination &&
        current &&
        info?.branch === result.branch &&
        destination?.remote === current.remote &&
        destination.branch === current.branch
      ) {
        await send(result, current.remote, current.branch, false);
      } else {
        const selected = result.defaultRemote ?? "";
        setRemote(selected);
        setTargetBranch(targetFor(result, selected));
        setSetUpstream(!result.upstreamRemote);
        onSetupChange(true);
      }
    } catch (cause) {
      if (id === request.current) setError(String(cause));
    } finally {
      operation.current = false;
      onBusyChange(false);
      if (id === request.current) {
        setLoading(false);
        onRefresh();
      }
    }
  }

  return (
    <div ref={control} className={`push-control${info && !info.upstreamRemote ? " push-publish" : ""}`}>
      <button
        ref={trigger}
        type="button"
        className={`push-trigger${pending ? " push-pending" : ""}`}
        aria-label={count ? `${t("push.title")} · ${t("push.commitsToPush", { count })}` : t("push.title")}
        aria-busy={pending}
        title={pushTitle}
        disabled={loading || pending || busy || setupOpen}
        onClick={() => void start(false)}
      >
        <span className="sync-glyph">
          <Icon name={pending ? "refresh-cw" : "arrow-up-from-line"} />
          {!pending && !!count && <span className="sync-count">{count > 99 ? "99+" : count}</span>}
        </span>
        <span className="control-label">
          {pending ? "Push…" : info && !info.upstreamRemote ? t("push.publishBranch") : "Push"}
        </span>
      </button>
      <button
        type="button"
        className="icon-button push-options"
        aria-label={t("push.destination")}
        title={t("push.chooseRemoteAndBranch")}
        disabled={loading || pending || busy}
        aria-expanded={setupOpen}
        aria-controls={`${pushId}-setup`}
        onClick={() => (setupOpen ? closeSetup() : void start(true))}
      >
        <Icon name="chevron-down" size={12} />
      </button>
      {pending && (
        <span className="sr-only" role="status">
          {t("push.pushing")}
        </span>
      )}
      {setupOpen && info && (
        <form
          ref={setup}
          id={`${pushId}-setup`}
          className="sync-setup"
          aria-label={t("push.destination")}
          aria-busy={pending}
          tabIndex={-1}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape" && !operation.current) {
              event.preventDefault();
              closeSetup();
            }
          }}
          onSubmit={async (event) => {
            event.preventDefault();
            if (!remote || !targetBranch.trim() || loading || operation.current) return;
            operation.current = true;
            onBusyChange(true);
            try {
              await send(info, remote, targetBranch.trim(), setUpstream);
            } finally {
              operation.current = false;
              onBusyChange(false);
              onRefresh();
            }
          }}
        >
          <span>
            {t("push.whereTo")} <code>{info.branch}</code>?
          </span>
          {!info.remotes.length ? (
            <span className="sync-setup-empty">{t("push.error.noRemotes")}</span>
          ) : (
            <fieldset disabled={pending || busy}>
              <select
                ref={remoteSelect}
                id={`${pushId}-remote`}
                aria-label="Remote"
                value={remote}
                onChange={(event) => {
                  setRemote(event.target.value);
                  setTargetBranch(targetFor(info, event.target.value));
                }}
              >
                {info.remotes.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <span aria-hidden="true">/</span>
              <input
                id={`${pushId}-branch`}
                aria-label={t("push.targetBranch")}
                value={targetBranch}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setTargetBranch(event.target.value)}
              />
              <label className="push-upstream" title={t("push.rememberDestination")}>
                <input
                  type="checkbox"
                  checked={setUpstream}
                  onChange={(event) => setSetUpstream(event.target.checked)}
                />
                {t("push.setUpstream")}
              </label>
            </fieldset>
          )}
          <div className="sync-setup-actions">
            <button type="button" disabled={pending} onClick={closeSetup}>
              {t("common.cancel")}
            </button>
            <button
              className="primary"
              type="submit"
              disabled={pending || loading || busy || !remote || !targetBranch.trim()}
            >
              {pending ? t("push.pushing") : t("push.pushCommits")}
            </button>
          </div>
        </form>
      )}
      {pullDialog}
      {rejected && (
        <PushRejectedDialog
          request={rejected}
          busy={pending}
          onClose={() => setRejected(null)}
          onIntegrate={() => void integrateAndPush(rejected)}
          onForce={() => {
            setRejected(null);
            setForcePush({
              source: rejected.source,
              remote: rejected.remote,
              target: rejected.target,
              upstream: rejected.upstream,
              expected: rejected.expected,
              lost: rejected.incoming,
              commits: rejected.commits,
            });
          }}
        />
      )}
      {forcePush && (
        <ForcePushDialog
          request={forcePush}
          busy={pending}
          onClose={() => setForcePush(null)}
          onConfirm={() => void confirmForcePush(forcePush)}
        />
      )}
    </div>
  );
}
