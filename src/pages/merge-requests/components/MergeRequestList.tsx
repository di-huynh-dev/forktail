import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { ProjectProfiles } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import type { InboxEntry, InboxFilter, InboxProject } from "../types/merge-requests.types";
import { inboxEntries, inboxFilters } from "../utils/inbox";
import MergeRequestRows from "./MergeRequestRows";

export default function MergeRequestList({
  connected,
  projects,
  filter,
  profiles,
  onFilter,
  onOpen,
  onRetry,
  onSettings,
}: {
  connected: boolean;
  projects: InboxProject[] | null;
  filter: InboxFilter;
  profiles: ProjectProfiles;
  onFilter: (filter: InboxFilter) => void;
  onOpen: (entry: InboxEntry) => void;
  onRetry: () => void;
  onSettings: () => void;
}) {
  const { t } = useI18n();
  if (!connected)
    return (
      <div className="merge-request-empty">
        <Icon name="git-pull-request" size={24} />
        <p>{t("mergeRequests.connectHint")}</p>
        <button type="button" onClick={onSettings}>
          {t("mergeRequests.openSettings")}
        </button>
      </div>
    );
  if (!projects) return <Skeleton rows={5} label={t("common.loading")} />;
  if (!projects.length)
    return (
      <div className="merge-request-empty">
        <Icon name="git-pull-request" size={24} />
        <p>{t("mergeRequests.noProjects")}</p>
        <button type="button" onClick={onSettings}>
          {t("mergeRequests.openSettings")}
        </button>
      </div>
    );
  const failed = projects.filter(({ error }) => error);
  const reading = projects.some(({ requests, error }) => !requests && !error);
  const entries = inboxEntries(projects, filter, profiles);
  const total = inboxEntries(projects, "all", profiles).length;
  return (
    <div className="merge-request-inbox">
      <div className="merge-request-filters" role="group" aria-label={t("mergeRequests.filters")}>
        {inboxFilters.map((item) => (
          <button key={item} type="button" aria-pressed={item === filter} onClick={() => onFilter(item)}>
            {t(`mergeRequests.filter.${item}`)} <span>{inboxEntries(projects, item, profiles).length}</span>
          </button>
        ))}
      </div>
      {failed.map(({ path, name, target, error }) => (
        <div key={path} className="merge-request-failed" role="alert">
          <span>
            <strong>{name}</strong> {t(`${target.provider}.error.${error?.code}`)} {error?.reason}
          </span>
          <button type="button" onClick={onRetry}>
            {t("common.retry")}
          </button>
        </div>
      ))}
      {entries.length > 0 && (
        <MergeRequestRows label={t("mergeRequests.title")} entries={entries} detailed onOpen={onOpen} />
      )}
      {reading && <Skeleton rows={entries.length ? 1 : 5} label={t("common.loading")} />}
      {!entries.length && !reading && (
        <div className="merge-request-empty">
          <p>{t(`mergeRequests.empty.${filter}`)}</p>
          {total > 0 && (
            <button type="button" onClick={() => onFilter("all")}>
              {t("mergeRequests.showAll", { count: total })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
