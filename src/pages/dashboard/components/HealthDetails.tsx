import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { HealthAction, HealthReason, RowActions } from "../types/dashboard.types";

const unshallow = "git fetch --unshallow";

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
  const run = (action: HealthAction) => {
    if (action.kind === "open") actions.onOpen(path);
    else if (action.kind === "fetch") actions.onFetch([path]);
    else if (action.kind === "pull") actions.onPull([path]);
    else if (action.kind === "unshallow") actions.onCopyCommand(unshallow);
    else actions.onShow(path, action);
  };
  return (
    <ul id={id} className="dashboard-health" aria-label={t("dashboard.why.title", { name })}>
      {reasons.map(({ id: reason, tone, values, action }) => (
        <li key={reason} data-tone={tone}>
          <Icon name={tone === "info" ? "info" : "triangle-alert"} size={12} />
          <span>
            {reason === "operation"
              ? t("dashboard.why.operation", {
                  operation: t(
                    `dashboard.stopped.${values.operation === "cherry-pick" ? "cherryPick" : values.operation}`,
                  ),
                })
              : t(`dashboard.why.${reason}`, values)}
          </span>
          {action && (
            <button type="button" onClick={() => run(action)}>
              {t(`dashboard.why.action.${action.kind}`)}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
