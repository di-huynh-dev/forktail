import { branchColorIndex } from "@/core/git/graph";
import type { CSSProperties } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { showToast } from "@/core/components/feedback/Toasts";
import { formatVersion, type UpdateState } from "@/core/services/app-updater";
import { useI18n } from "@/core/i18n/i18n";
import type { LastFetch } from "@/core/types/git.types";
import type { SettingsSection } from "@/app/settings-sections";

export function WorkspaceStatusBar({
  branch,
  sync,
  fetchStale,
  backgroundFetchError,
  mutating,
  fetchRemotes,
  lastFetch,
  clock,
  repositoryPath,
  updatedAt,
  appUpdate,
  onSettings,
}: {
  branch: string;
  sync: { ahead: number; behind: number; published: number } | null;
  fetchStale: boolean;
  backgroundFetchError: string | null;
  mutating: boolean;
  fetchRemotes: (remote: string | null) => Promise<void>;
  lastFetch: LastFetch | null;
  clock: number;
  repositoryPath: string;
  updatedAt: Date | null;
  appUpdate: UpdateState;
  onSettings: ((section?: SettingsSection) => void) | undefined;
}) {
  const { t, message, locale } = useI18n();
  return (
    <footer className="workspace-status">
      <span className="status-branch" style={{ "--lane": `var(--lane-${branchColorIndex(branch)})` } as CSSProperties}>
        <Icon name="git-branch" size={12} />
        {branch}
      </span>
      {sync ? (
        <span
          className={`status-sync${fetchStale ? " is-stale" : ""}`}
          title={
            `${t("push.commitsToPush", { count: sync.ahead })} · ${t("pull.commitsToPull", { count: sync.behind })}` +
            (sync.published ? `\n${t("push.alreadyOnRemote", { count: sync.published })}` : "")
          }
        >
          <Icon name="arrow-up-from-line" size={11} />
          {sync.ahead} <Icon name="arrow-down-to-line" size={11} />
          {sync.behind}
        </span>
      ) : (
        <span className="status-sync">{t("repository.noUpstream")}</span>
      )}
      {sync && (
        <button
          type="button"
          className={`status-fetch${fetchStale ? " is-stale" : ""}${backgroundFetchError ? " is-error" : ""}`}
          disabled={mutating}
          title={
            backgroundFetchError
              ? `${t("repository.backgroundFetchFailed")}\n${message(backgroundFetchError)}`
              : t(fetchStale ? "repository.fetchStaleHint" : "repository.fetchNow")
          }
          onClick={() => void fetchRemotes(null)}
        >
          {backgroundFetchError && <Icon name="triangle-alert" size={11} />}
          {lastFetch === null
            ? t("repository.neverFetched")
            : t(lastFetch.failed ? "repository.lastFetchFailed" : "repository.lastFetch", {
                time: formatRelativeTime(lastFetch.at * 1000, locale, clock),
              })}
        </button>
      )}
      <button
        type="button"
        title={t("repository.copyPath")}
        className="status-path"
        onClick={() =>
          void navigator.clipboard.writeText(repositoryPath).then(
            () => showToast({ text: t("file.pathCopied") }),
            () => showToast({ text: t("file.error.copyPathFailed"), error: true }),
          )
        }
      >
        {repositoryPath}
      </button>
      <span className="status-spacer" />
      {updatedAt && (
        <span title={updatedAt.toLocaleString(locale)}>
          {t("pipelines.updatedAt", {
            time: updatedAt.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
          })}
        </span>
      )}
      {appUpdate.currentVersion && (
        <button
          type="button"
          className={`status-version${appUpdate.phase === "available" ? " is-available" : appUpdate.phase === "ready" ? " is-ready" : ""}`}
          title={t("updates.openAboutHint", { version: formatVersion(appUpdate.currentVersion) })}
          onClick={() => onSettings?.("about")}
        >
          {(appUpdate.phase === "available" || appUpdate.phase === "ready") && (
            <span className="status-version-dot" aria-hidden="true" />
          )}
          <span>{formatVersion(appUpdate.currentVersion)}</span>
        </button>
      )}
      <Icon name="folder-git-2" size={12} />
      <span>{t("repository.local")}</span>
    </footer>
  );
}
