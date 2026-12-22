import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { CloneDraft } from "../types/repositories.types";

export function CloneAdvancedOptions({
  draft,
  onDraftChange,
}: {
  draft: CloneDraft;
  onDraftChange: (updater: (current: CloneDraft) => CloneDraft) => void;
}) {
  const { t } = useI18n();
  return (
    <details className="clone-advanced">
      <summary>
        <Icon name="chevron-right" size={12} />
        {t("clone.advancedSummary")}
      </summary>
      <div className="clone-advanced-body">
        <div className="clone-field">
          <label htmlFor="clone-branch">{t("clone.branchLabel")}</label>
          <input
            id="clone-branch"
            type="text"
            value={draft.branch}
            placeholder={t("clone.branchPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => onDraftChange((current) => ({ ...current, branch: event.target.value }))}
          />
        </div>
        <label className="clone-checkbox">
          <input
            type="checkbox"
            checked={draft.shallow}
            onChange={(event) => onDraftChange((current) => ({ ...current, shallow: event.target.checked }))}
          />
          <span>{t("clone.shallowClone")}</span>
        </label>
        <label className="clone-checkbox">
          <input
            type="checkbox"
            checked={draft.recurseSubmodules}
            onChange={(event) => onDraftChange((current) => ({ ...current, recurseSubmodules: event.target.checked }))}
          />
          <span>{t("clone.recurseSubmodules")}</span>
        </label>
      </div>
    </details>
  );
}
