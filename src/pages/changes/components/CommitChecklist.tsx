import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import { useGitPreferences } from "@/core/preferences/git-preferences";
import { LayoutDetails } from "@/core/preferences/LayoutPreferences";
import type { CommitCheck } from "../types/changes.types";
import { checkGroups } from "../utils/checklist";
import { CommitCheckGroups } from "./CommitCheckGroups";

export function CommitChecklist({ check, failed }: { check: CommitCheck | null; failed: boolean }) {
  const { t } = useI18n();
  const { largeFileMb } = useGitPreferences();
  const groups = checkGroups(check?.files ?? [], largeFileMb);
  const review = groups.some((group) => group.review);
  const incomplete = failed || (!!check && !check.complete);
  const state = review ? "review" : incomplete ? "incomplete" : !check ? "checking" : groups.length ? "notes" : "clear";
  return (
    <LayoutDetails className="commit-description commit-checklist" section="commit:checklist" defaultOpen={false}>
      <summary>
        <Icon name="chevron-down" size={14} />
        <span>{t("commitChecklist.title")}</span>
        <span className="commit-checklist-state" data-state={state} role="status">
          {t(`commitChecklist.state.${state}`, { count: groups.length })}
        </span>
      </summary>
      <div>
        {incomplete && <p>{t("commitChecklist.incompleteHint")}</p>}
        {groups.length ? (
          <CommitCheckGroups groups={groups} />
        ) : (
          state === "clear" && <p>{t("commitChecklist.clearHint")}</p>
        )}
      </div>
    </LayoutDetails>
  );
}
