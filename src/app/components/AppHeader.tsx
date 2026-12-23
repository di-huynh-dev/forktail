import { GroupSwitcher } from "@/pages/repositories/components/RepoGroupViews";
import RepositoryTabs, { type TabStatus } from "@/pages/repositories/components/RepositoryTabs";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { formatVersion, restartToUpdate, type UpdateState } from "@/core/services/app-updater";
import { useI18n } from "@/core/i18n/i18n";
import type { Repository, RepositoryTab, RepositoryTabsState } from "@/pages/repositories/utils/repository-session";
import type { RepoGroups } from "@/pages/repositories/utils/repo-groups";
import type { Dispatch, SetStateAction } from "react";
import type { PanelPreferences } from "@/app/utils/panel-preferences";
import type { ActiveCloneJob } from "@/pages/repositories/utils/clone-helpers";
import type { SettingsSection } from "@/app/settings-sections";
import type { Home } from "@/app/utils/home";
import { modifierKey } from "@/core/utils/keyboard";
import type { GroupDialogState } from "@/pages/repositories/types/repositories.types";

export function AppHeader({
  session,
  groups,
  busy,
  switchGroup,
  activate,
  setGroupDialog,
  openEnvironments,
  tabs,
  tabStatus,
  home,
  onWorkspace,
  mergeRequests,
  busyPaths,
  closeTab,
  fetchRepositories,
  panelPreferences,
  setPanelPreferences,
  activeClone,
  openMode,
  setOpenMode,
  setShowOpen,
  repository,
  desktop,
  appUpdate,
  runUpdateDownload,
  openSettings,
}: {
  session: RepositoryTabsState;
  groups: RepoGroups;
  busy: boolean;
  switchGroup: (id: string | null) => Promise<void>;
  activate: (path: string) => void;
  setGroupDialog: Dispatch<SetStateAction<GroupDialogState | null>>;
  openEnvironments: (() => void) | null;
  tabs: RepositoryTab[];
  tabStatus: Record<string, TabStatus>;
  home: Home;
  onWorkspace: () => void;
  mergeRequests: { waiting: number; onOpen: () => void } | null;
  busyPaths: Set<string>;
  closeTab: (path: string, confirmed?: boolean) => void;
  fetchRepositories: (paths: string[]) => Promise<void>;
  panelPreferences: PanelPreferences;
  setPanelPreferences: Dispatch<SetStateAction<PanelPreferences>>;
  activeClone: ActiveCloneJob | null;
  openMode: "open" | "clone" | "init";
  setOpenMode: Dispatch<SetStateAction<"open" | "clone" | "init">>;
  setShowOpen: Dispatch<SetStateAction<boolean>>;
  repository: Repository | null;
  desktop: boolean;
  appUpdate: UpdateState;
  runUpdateDownload: () => Promise<void>;
  openSettings: (section?: SettingsSection) => void;
}) {
  const { t } = useI18n();
  const showOpen = home !== null;
  const returns = home === "start" && !!repository;
  return (
    <header className="app-header" data-tauri-drag-region>
      <button
        type="button"
        className="icon-button workspace-home"
        aria-pressed={home === "workspace"}
        aria-label={t("dashboard.title")}
        title={`${t("dashboard.openHint")} (${modifierKey}+Shift+H)`}
        onClick={onWorkspace}
      >
        <Icon name="house" />
      </button>
      {mergeRequests && (
        <button
          type="button"
          className="icon-button merge-requests-button"
          aria-pressed={home === "reviews"}
          aria-label={
            mergeRequests.waiting
              ? t("mergeRequests.waitingCount", { count: mergeRequests.waiting })
              : t("mergeRequests.title")
          }
          title={
            mergeRequests.waiting
              ? t("mergeRequests.waitingCount", { count: mergeRequests.waiting })
              : t("mergeRequests.title")
          }
          onClick={mergeRequests.onOpen}
        >
          <Icon name="git-pull-request" />
          {mergeRequests.waiting > 0 && <span aria-hidden="true">{mergeRequests.waiting}</span>}
        </button>
      )}
      {(session.tabs.length > 0 || groups.groups.length > 0) && (
        <GroupSwitcher
          state={groups}
          tabs={session.tabs}
          busy={busy}
          onSwitch={(id) => void switchGroup(id)}
          onSelectTab={activate}
          onNew={() => setGroupDialog({ group: null })}
          onEdit={(group) => setGroupDialog({ group })}
          onEnvironments={openEnvironments}
        />
      )}
      {tabs.length ? (
        <RepositoryTabs
          tabs={tabs}
          status={tabStatus}
          activePath={session.activePath}
          showOpen={showOpen}
          busy={busy}
          busyPaths={busyPaths}
          onSelect={activate}
          onClose={closeTab}
          onFetch={(paths) => void fetchRepositories(paths)}
          groupWorktrees={panelPreferences.groupWorktreeTabs}
          onGroupWorktreesChange={(groupWorktreeTabs) =>
            setPanelPreferences((current) => ({ ...current, groupWorktreeTabs }))
          }
        />
      ) : (
        <strong className="app-wordmark">Forktail</strong>
      )}
      {activeClone && (
        <button
          type="button"
          className="clone-tab-pill"
          data-active={home === "start" && openMode === "clone"}
          aria-label={t("clone.tabTitle", { name: activeClone.name })}
          title={`${activeClone.name} · ${activeClone.url}`}
          onClick={() => {
            setOpenMode("clone");
            setShowOpen(true);
          }}
        >
          <span className="clone-spinner" aria-hidden="true" />
          <span className="clone-tab-pill-name">{activeClone.name}</span>
          {activeClone.percent !== null && <span className="clone-tab-pill-pct">{activeClone.percent}%</span>}
        </button>
      )}
      <button
        className="icon-button open-repository"
        disabled={busy}
        onClick={() => setShowOpen((value) => !value || !repository)}
        aria-label={returns ? t("repository.returnTo") : t("repository.openTitle")}
        title={returns ? t("repository.returnTo") : t("repository.openTitle")}
      >
        <Icon name={returns ? "x" : "plus"} />
      </button>
      {panelPreferences.singleRowHeader ? (
        <div id="workspace-toolbar-slot" className="header-toolbar-slot" data-tauri-drag-region />
      ) : (
        <div className="header-spacer" data-tauri-drag-region />
      )}
      {desktop && appUpdate.phase === "available" && appUpdate.version && (
        <button
          type="button"
          className="update-pill"
          title={t("updates.updateTo", { version: formatVersion(appUpdate.version) })}
          onClick={() => void runUpdateDownload()}
        >
          <Icon name="arrow-down-to-line" size={12} />
          <span>{t("updates.updateShort", { version: formatVersion(appUpdate.version) })}</span>
        </button>
      )}
      {desktop && appUpdate.phase === "downloading" && (
        <button type="button" className="update-pill is-downloading" disabled aria-busy="true">
          <span className="clone-spinner" aria-hidden="true" />
          <span>{t("updates.downloadingShort")}</span>
          {appUpdate.percent !== null && <span className="update-pill-pct">{appUpdate.percent}%</span>}
        </button>
      )}
      {desktop && appUpdate.phase === "ready" && (
        <button
          type="button"
          className="update-pill is-ready"
          title={t("updates.restartToUpdate")}
          onClick={() => void restartToUpdate()}
        >
          <Icon name="refresh-cw" size={12} />
          <span>{t("updates.restartToUpdate")}</span>
        </button>
      )}
      {(!repository || showOpen) &&
        desktop &&
        appUpdate.currentVersion &&
        appUpdate.phase !== "available" &&
        appUpdate.phase !== "downloading" &&
        appUpdate.phase !== "ready" && (
          <button
            type="button"
            className="header-version-chip"
            title={t("updates.openAboutHint", { version: formatVersion(appUpdate.currentVersion) })}
            onClick={() => openSettings("about")}
          >
            {formatVersion(appUpdate.currentVersion)}
          </button>
        )}
      {(!repository || showOpen) && (
        <button
          className="icon-button"
          aria-label={t("settings.title")}
          title={t("settings.title")}
          onClick={() => openSettings()}
        >
          <Icon name="settings-2" />
          {(appUpdate.phase === "available" || appUpdate.phase === "ready") && (
            <span
              className={`update-indicator-dot${appUpdate.phase === "ready" ? " is-ready" : ""}`}
              aria-hidden="true"
            />
          )}
        </button>
      )}
    </header>
  );
}
