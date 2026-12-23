import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { HealthReason, RowActions } from "../types/dashboard.types";
import { reasonText, runHealthAction } from "../utils/health";

export function HealthDetails({
  id,
  path,
  name,
  reasons,
  actions,
}: {
  id: string;
  path: string;
  name: string;
  reasons: HealthReason[];
  actions: RowActions;
}) {
  const { t } = useI18n();
  return (
    <ul id={id} className="dashboard-health" aria-label={t("dashboard.why.title", { name })}>
      {reasons.map((reason) => (
        <li key={reason.id} data-tone={reason.tone}>
          <Icon name={reason.tone === "info" ? "info" : "triangle-alert"} size={12} />
          <span>{reasonText(reason, t)}</span>
          {reason.action && (
            <button type="button" onClick={() => runHealthAction(path, reason.action!, actions)}>
              {t(`dashboard.why.action.${reason.action.kind}`)}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
