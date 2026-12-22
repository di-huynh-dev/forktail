import type { MergeStrategy, WorkflowStep } from "../utils/workflows";
import { useI18n } from "@/core/i18n/i18n";

export function WorkflowStepFields({ step, updateStep, index, branchListId }: {
  step: WorkflowStep;
  updateStep: (index: number, next: WorkflowStep) => void;
  index: number;
  branchListId: string;
}) {
  const { t } = useI18n();
  return (
    <>
      {step.type === "fetch" && (
        <div className="workflow-step-fields">
          <div className="workflow-field">
            <label>{t("workflows.field.remote")}</label>
            <input
              type="text"
              value={step.remote ?? ""}
              placeholder="origin"
              onChange={(e) =>
                updateStep(index, {
                  ...step,
                  remote: e.target.value.trim() || null,
                })
              }
            />
          </div>
          <label className="workflow-check" style={{ paddingBottom: 6 }}>
            <input
              type="checkbox"
              checked={step.prune}
              onChange={(e) =>
                updateStep(index, { ...step, prune: e.target.checked })
              }
            />
            <span>{t("workflows.field.prune")}</span>
          </label>
        </div>
      )}

      {step.type === "promote" && (
        <>
          <div className="workflow-step-fields">
            <div className="workflow-field">
              <label>{t("workflows.field.sourceBranch")}</label>
              <input
                type="text"
                list={branchListId}
                value={step.source}
                placeholder="dev"
                onChange={(e) =>
                  updateStep(index, { ...step, source: e.target.value })
                }
              />
            </div>
            <div className="workflow-field">
              <label>{t("workflows.field.targetBranch")}</label>
              <input
                type="text"
                list={branchListId}
                value={step.target}
                placeholder="int"
                onChange={(e) =>
                  updateStep(index, { ...step, target: e.target.value })
                }
              />
            </div>
            <div className="workflow-field">
              <label>{t("workflows.field.strategy")}</label>
              <select
                value={step.strategy}
                onChange={(e) =>
                  updateStep(index, {
                    ...step,
                    strategy: e.target.value as MergeStrategy,
                  })
                }
              >
                <option value="auto">{t("workflows.strategy.auto")}</option>
                <option value="fast-forward">
                  {t("workflows.strategy.fastForward")}
                </option>
                <option value="no-ff">{t("workflows.strategy.noFf")}</option>
              </select>
            </div>
          </div>
          <div className="workflow-check-row">
            <label className="workflow-check">
              <input
                type="checkbox"
                checked={step.pullBefore}
                onChange={(e) =>
                  updateStep(index, { ...step, pullBefore: e.target.checked })
                }
              />
              <span>{t("workflows.field.pullBefore")}</span>
            </label>
            <label className="workflow-check">
              <input
                type="checkbox"
                checked={step.pushAfter}
                onChange={(e) =>
                  updateStep(index, { ...step, pushAfter: e.target.checked })
                }
              />
              <span>{t("workflows.field.pushAfter")}</span>
            </label>
          </div>
        </>
      )}

      {step.type === "checkout" && (
        <div className="workflow-step-fields">
          <div className="workflow-field">
            <label>{t("workflows.field.branch")}</label>
            <input
              type="text"
              list={branchListId}
              value={step.branch}
              placeholder="dev"
              onChange={(e) =>
                updateStep(index, { ...step, branch: e.target.value })
              }
            />
          </div>
        </div>
      )}

      {step.type === "merge" && (
        <div className="workflow-step-fields">
          <div className="workflow-field">
            <label>{t("workflows.field.sourceBranch")}</label>
            <input
              type="text"
              list={branchListId}
              value={step.source}
              placeholder="dev"
              onChange={(e) =>
                updateStep(index, { ...step, source: e.target.value })
              }
            />
          </div>
          <div className="workflow-field">
            <label>{t("workflows.field.strategy")}</label>
            <select
              value={step.strategy}
              onChange={(e) =>
                updateStep(index, {
                  ...step,
                  strategy: e.target.value as MergeStrategy,
                })
              }
            >
              <option value="auto">{t("workflows.strategy.auto")}</option>
              <option value="fast-forward">
                {t("workflows.strategy.fastForward")}
              </option>
              <option value="no-ff">{t("workflows.strategy.noFf")}</option>
            </select>
          </div>
        </div>
      )}

      {step.type === "push" && (
        <div className="workflow-step-fields">
          <div className="workflow-field">
            <label>{t("workflows.field.branchOptional")}</label>
            <input
              type="text"
              list={branchListId}
              value={step.branch ?? ""}
              placeholder={t("workflows.field.currentBranchPlaceholder")}
              disabled={step.pushTags}
              onChange={(e) =>
                updateStep(index, {
                  ...step,
                  branch: e.target.value.trim() || null,
                })
              }
            />
          </div>
          <div className="workflow-field">
            <label>{t("workflows.field.remote")}</label>
            <input
              type="text"
              value={step.remote ?? ""}
              placeholder="origin"
              onChange={(e) =>
                updateStep(index, {
                  ...step,
                  remote: e.target.value.trim() || null,
                })
              }
            />
          </div>
          <label className="workflow-check" style={{ paddingBottom: 6 }}>
            <input
              type="checkbox"
              checked={step.pushTags}
              onChange={(e) =>
                updateStep(index, { ...step, pushTags: e.target.checked })
              }
            />
            <span>{t("workflows.field.pushTagsOnly")}</span>
          </label>
        </div>
      )}

      {step.type === "createTag" && (
        <>
          <div className="workflow-step-fields">
            <div className="workflow-field">
              <label>{t("workflows.field.tagName")}</label>
              <input
                type="text"
                value={step.name}
                placeholder="{{next_patch}}"
                onChange={(e) =>
                  updateStep(index, { ...step, name: e.target.value })
                }
              />
            </div>
            <div className="workflow-field wide">
              <label>{t("workflows.field.tagMessage")}</label>
              <input
                type="text"
                value={step.message ?? ""}
                placeholder="Release {{tag}}"
                onChange={(e) =>
                  updateStep(index, {
                    ...step,
                    message: e.target.value || null,
                  })
                }
              />
            </div>
          </div>
          <div className="workflow-check-row">
            <label className="workflow-check">
              <input
                type="checkbox"
                checked={step.push}
                onChange={(e) =>
                  updateStep(index, { ...step, push: e.target.checked })
                }
              />
              <span>{t("workflows.field.pushTag")}</span>
            </label>
            <label className="workflow-check">
              <input
                type="checkbox"
                checked={step.promptName}
                onChange={(e) =>
                  updateStep(index, { ...step, promptName: e.target.checked })
                }
              />
              <span>{t("workflows.field.promptTagName")}</span>
            </label>
          </div>
        </>
      )}

      {step.type === "command" && (
        <>
          <div className="workflow-step-fields">
            <div className="workflow-field wide">
              <label>{t("workflows.field.shellCommand")}</label>
              <input
                type="text"
                style={{ fontFamily: "var(--mono)" }}
                value={step.command}
                placeholder="npm test"
                onChange={(e) =>
                  updateStep(index, { ...step, command: e.target.value })
                }
              />
            </div>
            <div className="workflow-field">
              <label>{t("workflows.field.labelOptional")}</label>
              <input
                type="text"
                value={step.label ?? ""}
                placeholder="Run tests"
                onChange={(e) =>
                  updateStep(index, {
                    ...step,
                    label: e.target.value || null,
                  })
                }
              />
            </div>
            <div className="workflow-field">
              <label>{t("workflows.field.cwdOptional")}</label>
              <input
                type="text"
                value={step.cwd ?? ""}
                placeholder="."
                onChange={(e) =>
                  updateStep(index, {
                    ...step,
                    cwd: e.target.value.trim() || null,
                  })
                }
              />
            </div>
          </div>
          <span className="workflow-hint">
            {t("workflows.variablesHint")}: <code>{"{{branch}}"}</code>{" "}
            <code>{"{{tag}}"}</code> <code>{"{{repo_name}}"}</code>{" "}
            <code>{"{{date}}"}</code>
          </span>
        </>
      )}
    </>
  );
}
