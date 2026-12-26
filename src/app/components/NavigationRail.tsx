import { Icon } from "@/core/components/icon/WorkspaceControls";
import KeyboardHelp from "@/app/KeyboardHelp";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, MouseEvent, RefObject, SetStateAction } from "react";
import type { WorkflowRunSnapshot } from "@/pages/workflows/utils/workflows";
import type { SettingsSection } from "@/app/settings-sections";
import type { UpdateState } from "@/core/services/app-updater";
import type { useRailDrag } from "@/app/hooks/use-rail-drag";

type RailDrag = ReturnType<typeof useRailDrag>;

export function NavigationRail({
  railDragged,
  leavePipelines,
  startRailDrag,
  moveRailDrag,
  endRailDrag,
  cancelRailDrag,
  railKeyDown,
  railOrder,
  railProps,
  toggleSidebar,
  sidebarOpen,
  showGroup,
  overlayOpen,
  sidebarId,
  onGroupViewChange,
  setSidebarRequested,
  commitPanelInMenu,
  setCommitPanelOpen,
  commitPanelOpen,
  bare,
  requestsLabel,
  onRequests,
  pipelinesOpen,
  showPipelines,
  hasFailedPipelineAlert,
  hasPassedPipelineAlert,
  hasWatchedPipeline,
  workflowsOpen,
  showWorkflows,
  activeWorkflowRun,
  securityOpen,
  showSecurity,
  terminalTrigger,
  toggleTerminal,
  terminalOpen,
  toolView,
  onSettings,
  appUpdate,
}: {
  railDragged: RailDrag["railDragged"];
  leavePipelines: (event: MouseEvent<HTMLElement>) => void;
  startRailDrag: RailDrag["startRailDrag"];
  moveRailDrag: RailDrag["moveRailDrag"];
  endRailDrag: RailDrag["endRailDrag"];
  cancelRailDrag: RailDrag["cancelRailDrag"];
  railKeyDown: RailDrag["railKeyDown"];
  railOrder: RailDrag["railOrder"];
  railProps: RailDrag["railProps"];
  toggleSidebar: () => void;
  sidebarOpen: boolean;
  showGroup: boolean;
  overlayOpen: boolean;
  sidebarId: string;
  onGroupViewChange: ((open: boolean) => void) | undefined;
  setSidebarRequested: (open: boolean) => void;
  commitPanelInMenu: boolean;
  setCommitPanelOpen: Dispatch<SetStateAction<boolean>>;
  commitPanelOpen: boolean;
  bare: boolean;
  requestsLabel: string;
  onRequests: () => void;
  pipelinesOpen: boolean;
  showPipelines: () => void;
  hasFailedPipelineAlert: boolean;
  hasPassedPipelineAlert: boolean;
  hasWatchedPipeline: boolean;
  workflowsOpen: boolean;
  showWorkflows: () => void;
  activeWorkflowRun: WorkflowRunSnapshot | null;
  securityOpen: boolean;
  showSecurity: () => void;
  terminalTrigger: RefObject<HTMLButtonElement | null>;
  toggleTerminal: () => void;
  terminalOpen: boolean;
  toolView: "terminal" | "activity";
  onSettings: ((section?: SettingsSection) => void) | undefined;
  appUpdate: UpdateState;
}) {
  const { t } = useI18n();
  return (
    <nav
      className="navigation-rail"
      aria-label={t("repository.mainNavigation")}
      onClickCapture={(event) => {
        if (railDragged.current) {
          railDragged.current = false;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        leavePipelines(event);
      }}
      onPointerDown={startRailDrag}
      onPointerMove={moveRailDrag}
      onPointerUp={endRailDrag}
      onPointerCancel={cancelRailDrag}
      onLostPointerCapture={cancelRailDrag}
      onKeyDown={railKeyDown}
    >
      {railOrder.map((item) => {
        switch (item) {
          case "repository":
            return (
              <button
                key="repository"
                {...railProps("repository")}
                data-view
                className="icon-button sidebar-toggle"
                onClick={toggleSidebar}
                title={sidebarOpen ? t("layout.hideRepositoryPanel") : t("layout.showRepositoryPanel")}
                aria-label={sidebarOpen ? t("layout.hideRepositoryPanel") : t("layout.showRepositoryPanel")}
                data-open={sidebarOpen && !showGroup}
                aria-expanded={sidebarOpen && !showGroup && !overlayOpen}
                aria-controls={sidebarId}
              >
                <Icon name="folders" size={20} />
              </button>
            );
          case "group":
            return (
              <button
                key="group"
                {...railProps("group")}
                data-view
                className="icon-button group-view-toggle"
                onClick={() => {
                  if (showGroup) {
                    onGroupViewChange?.(false);
                    setSidebarRequested(false);
                  } else {
                    onGroupViewChange?.(true);
                    if (commitPanelInMenu) setCommitPanelOpen(false);
                  }
                }}
                title={showGroup ? t("groups.hideView") : t("groups.showView")}
                aria-label={showGroup ? t("groups.hideView") : t("groups.showView")}
                data-open={showGroup}
                aria-expanded={showGroup && !overlayOpen}
                aria-controls={sidebarId}
              >
                <Icon name="layers" size={20} />
              </button>
            );
          case "commit":
            return commitPanelInMenu ? (
              <button
                key="commit"
                {...railProps("commit")}
                data-view
                className="icon-button commit-panel-toggle"
                onClick={() => {
                  if (commitPanelOpen) setSidebarRequested(false);
                  else onGroupViewChange?.(false);
                  setCommitPanelOpen(!commitPanelOpen);
                }}
                title={commitPanelOpen ? t("layout.hideCommitPanel") : t("layout.showCommitPanel")}
                aria-label={commitPanelOpen ? t("layout.hideCommitPanel") : t("layout.showCommitPanel")}
                data-open={commitPanelOpen}
                aria-expanded={commitPanelOpen && !overlayOpen}
              >
                <Icon name="git-commit-horizontal" size={20} />
              </button>
            ) : null;
          case "pull-requests":
            return (
              <button
                key="pull-requests"
                {...railProps("pull-requests")}
                type="button"
                className="icon-button"
                aria-label={requestsLabel}
                title={requestsLabel}
                disabled={bare}
                onClick={onRequests}
              >
                <Icon name="git-pull-request" size={20} />
              </button>
            );
          case "pipelines":
            return (
              <button
                key="pipelines"
                {...railProps("pipelines")}
                type="button"
                className="icon-button"
                aria-label={t("pipelines.title")}
                title={t("pipelines.title")}
                aria-pressed={pipelinesOpen}
                onClick={showPipelines}
              >
                <Icon name="workflow" size={20} />
                {!pipelinesOpen && (hasFailedPipelineAlert || hasPassedPipelineAlert || hasWatchedPipeline) && (
                  <span
                    className={`update-indicator-dot${hasFailedPipelineAlert ? " is-failed" : hasPassedPipelineAlert ? " is-ready" : ""}`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          case "workflows":
            return (
              <button
                key="workflows"
                {...railProps("workflows")}
                type="button"
                className="icon-button"
                aria-label={t("workflows.title")}
                title={t("workflows.title")}
                disabled={bare}
                aria-pressed={workflowsOpen}
                onClick={showWorkflows}
              >
                <Icon name="zap" size={20} />
                {activeWorkflowRun?.status === "pausedConflict" && (
                  <span className="update-indicator-dot is-ready" aria-hidden="true" />
                )}
              </button>
            );
          case "security":
            return (
              <button
                key="security"
                {...railProps("security")}
                type="button"
                className="icon-button"
                aria-label={t("security.title")}
                title={t("security.title")}
                disabled={bare}
                aria-pressed={securityOpen}
                onClick={showSecurity}
              >
                <Icon name="shield-check" size={20} />
              </button>
            );
          case "terminal":
            return (
              <button
                key="terminal"
                {...railProps("terminal")}
                data-view
                ref={terminalTrigger}
                className="icon-button"
                onClick={toggleTerminal}
                aria-label={t(terminalOpen && toolView === "terminal" ? "terminal.hide" : "terminal.show")}
                title={t(terminalOpen && toolView === "terminal" ? "terminal.hide" : "terminal.show")}
                data-open={terminalOpen && toolView === "terminal"}
                aria-expanded={terminalOpen && toolView === "terminal"}
              >
                <Icon name="terminal" size={20} />
              </button>
            );
        }
      })}
      <div className="rail-spacer" />
      <KeyboardHelp />
      <button
        className="icon-button"
        onClick={() => onSettings?.()}
        aria-label={t("settings.title")}
        title={t("settings.title")}
      >
        <Icon name="settings-2" size={20} />
        {(appUpdate.phase === "available" || appUpdate.phase === "ready") && (
          <span
            className={`update-indicator-dot${appUpdate.phase === "ready" ? " is-ready" : ""}`}
            aria-hidden="true"
          />
        )}
      </button>
    </nav>
  );
}
