import { moveStep, type WorkflowDefinition, type WorkflowScope, type WorkflowStep, type WorkflowStepType } from "../utils/workflows";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { WorkflowStepFields } from "./WorkflowStepFields";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, SetStateAction } from "react";

export function WorkflowBuilder({ draftError, draft, setDraft, removeStep, updateStep, branchListId, addStep }: {
  draftError: string | null;
  draft: WorkflowDefinition;
  setDraft: Dispatch<SetStateAction<WorkflowDefinition | null>>;
  removeStep: (index: number) => void;
  updateStep: (index: number, next: WorkflowStep) => void;
  branchListId: string;
  addStep: (type: WorkflowStepType) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="workflow-builder">
      {draftError && <div className="workflow-error-inline">{draftError}</div>}

      <div className="workflow-form-row">
        <div className="workflow-field">
          <label htmlFor="wf-name">{t("workflows.nameLabel")}</label>
          <input
            id="wf-name"
            type="text"
            value={draft.name}
            placeholder={t("workflows.namePlaceholder")}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </div>
        <div className="workflow-field">
          <label htmlFor="wf-scope">{t("workflows.scopeLabel")}</label>
          <select
            id="wf-scope"
            value={draft.scope}
            onChange={(e) =>
              setDraft({ ...draft, scope: e.target.value as WorkflowScope })
            }
          >
            <option value="repo">{t("workflows.scope.repo")}</option>
            <option value="global">{t("workflows.scope.global")}</option>
            <option value="shared">{t("workflows.scope.shared")}</option>
          </select>
        </div>
      </div>

      <div className="workflow-check-row">
        <label className="workflow-check">
          <input
            type="checkbox"
            checked={draft.favorite}
            onChange={(e) => setDraft({ ...draft, favorite: e.target.checked })}
          />
          <span>{t("workflows.favoriteOption")}</span>
        </label>
      </div>

      <div className="workflow-steps-editor">
        {draft.steps.map((step, index) => (
          <div className="workflow-step-card" key={index}>
            <div className="workflow-step-head">
              <span className="workflow-step-badge">
                <span className="workflow-step-index">{index + 1}</span>
                <span>{t(`workflows.stepType.${step.type}`)}</span>
              </span>
              <div className="workflow-step-controls">
                <button
                  type="button"
                  className="workflows-btn sm icon-only"
                  disabled={index === 0}
                  title={t("workflows.moveUp")}
                  onClick={() =>
                    setDraft({ ...draft, steps: moveStep(draft.steps, index, index - 1) })
                  }
                >
                  <Icon name="arrow-up" size={12} />
                </button>
                <button
                  type="button"
                  className="workflows-btn sm icon-only"
                  disabled={index === draft.steps.length - 1}
                  title={t("workflows.moveDown")}
                  onClick={() =>
                    setDraft({ ...draft, steps: moveStep(draft.steps, index, index + 1) })
                  }
                >
                  <Icon name="arrow-down" size={12} />
                </button>
                <button
                  type="button"
                  className="workflows-btn sm icon-only"
                  title={t("common.delete")}
                  onClick={() => removeStep(index)}
                >
                  <Icon name="trash-2" size={12} />
                </button>
              </div>
            </div>

            <WorkflowStepFields step={step} updateStep={updateStep} index={index} branchListId={branchListId} />
          </div>
        ))}
      </div>

      <div className="workflow-add-steps">
        <button type="button" className="workflows-btn sm" onClick={() => addStep("promote")}>
          + {t("workflows.stepType.promote")}
        </button>
        <button type="button" className="workflows-btn sm" onClick={() => addStep("createTag")}>
          + {t("workflows.stepType.createTag")}
        </button>
        <button type="button" className="workflows-btn sm" onClick={() => addStep("command")}>
          + {t("workflows.stepType.command")}
        </button>
        <button type="button" className="workflows-btn sm" onClick={() => addStep("fetch")}>
          + {t("workflows.stepType.fetch")}
        </button>
        <button type="button" className="workflows-btn sm" onClick={() => addStep("checkout")}>
          + {t("workflows.stepType.checkout")}
        </button>
        <button type="button" className="workflows-btn sm" onClick={() => addStep("merge")}>
          + {t("workflows.stepType.merge")}
        </button>
        <button type="button" className="workflows-btn sm" onClick={() => addStep("push")}>
          + {t("workflows.stepType.push")}
        </button>
      </div>

      <div className="workflow-guardrails-box">
        <label className="workflow-check">
          <input
            type="checkbox"
            checked={draft.guardrails.autoStash}
            onChange={(e) =>
              setDraft({
                ...draft,
                guardrails: { ...draft.guardrails, autoStash: e.target.checked },
              })
            }
          />
          <span>{t("workflows.guardrails.autoStash")}</span>
        </label>
        <label className="workflow-check">
          <input
            type="checkbox"
            checked={draft.guardrails.restoreBranch}
            onChange={(e) =>
              setDraft({
                ...draft,
                guardrails: { ...draft.guardrails, restoreBranch: e.target.checked },
              })
            }
          />
          <span>{t("workflows.guardrails.restoreBranch")}</span>
        </label>
      </div>
    </div>
  );
}
