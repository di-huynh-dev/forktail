import { useI18n } from "@/core/i18n/i18n";

const waiting = ["pending", "created", "preparing", "waiting_for_resource"];

export function PipelineProgress({ statuses, duration }: { statuses: string[]; duration: string | null }) {
  const { t } = useI18n();
  const total = statuses.length;
  if (!total) return null;
  const success = statuses.filter((status) => status === "success").length;
  const failed = statuses.filter((status) => status === "failed").length;
  const running = statuses.filter((status) => status === "running").length;
  const pending = statuses.filter((status) => waiting.includes(status)).length;
  const segments: [string, number][] = [
    ["success", success],
    ["failed", failed],
    ["running", running],
    ["pending", pending],
    ["skipped", Math.max(0, total - success - failed - running - pending)],
  ];
  const text =
    failed > 0
      ? t("pipelines.progressFailed", { count: failed, done: success, total })
      : running > 0 || pending > 0
        ? t("pipelines.progressRunning", { running, pending })
        : t("pipelines.progressCompleted", { done: success, total });
  return (
    <div className="pipeline-progress">
      <div className="pipeline-progress-track" aria-hidden="true">
        {segments.map(
          ([status, count]) =>
            count > 0 && (
              <span
                key={status}
                className="pipeline-progress-seg"
                data-status={status}
                style={{ width: `${(count / total) * 100}%` }}
              />
            ),
        )}
      </div>
      <span className="pipeline-progress-label">
        {text}
        {duration !== null ? ` · ${duration}` : ""}
      </span>
    </div>
  );
}
