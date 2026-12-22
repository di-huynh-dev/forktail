import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { RefObject } from "react";
import type { WorkflowDefinition, WorkflowRunSnapshot } from "@/pages/workflows/utils/workflows";

export function WorkflowQuickMenu({
  quickRunMenu,
  activeWorkflowRun,
  showWorkflows,
  workflowList,
  openWorkflowRun,
}: {
  quickRunMenu: RefObject<HTMLDetailsElement | null>;
  activeWorkflowRun: WorkflowRunSnapshot | null;
  showWorkflows: () => void;
  workflowList: WorkflowDefinition[];
  openWorkflowRun: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <details
      ref={quickRunMenu}
      className={`workflows-quick-menu${activeWorkflowRun?.status === "pausedConflict" ? " has-paused" : ""}`}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          quickRunMenu.current!.open = false;
          quickRunMenu.current?.querySelector<HTMLElement>("summary")?.focus();
        }
      }}
    >
      <summary aria-label={t("workflows.quickRun")} title={t("workflows.quickRun")}>
        <Icon name="zap" size={14} />
        <Icon name="chevron-down" size={11} />
      </summary>
      <div className="workflows-quick-popover">
        {activeWorkflowRun?.status === "pausedConflict" && (
          <>
            <button
              type="button"
              className="workflows-quick-item"
              onClick={() => {
                quickRunMenu.current!.open = false;
                showWorkflows();
              }}
            >
              <span>⚠ {activeWorkflowRun.workflowName}</span>
              <small>{t("workflows.resume")}</small>
            </button>
            <div className="workflows-quick-sep" />
          </>
        )}
        {workflowList
          .filter((wf) => wf.favorite)
          .map((wf) => (
            <button
              key={wf.id}
              type="button"
              className="workflows-quick-item"
              onClick={() => {
                quickRunMenu.current!.open = false;
                openWorkflowRun(wf.id);
              }}
            >
              <span>{wf.name}</span>
              <Icon name="play" size={11} />
            </button>
          ))}
        <div className="workflows-quick-sep" />
        <button
          type="button"
          className="workflows-quick-item"
          onClick={() => {
            quickRunMenu.current!.open = false;
            showWorkflows();
          }}
        >
          <span>{t("workflows.manageAll")}</span>
          <Icon name="zap" size={12} />
        </button>
      </div>
    </details>
  );
}
