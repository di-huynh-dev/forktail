import type { CSSProperties } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { branchColorIndex } from "@/core/git/graph";
import { useI18n } from "@/core/i18n/i18n";
import type { RepositoryStatus } from "@/core/types/git.types";
import { formatRelativeTime } from "@/core/utils/relative-time";

const Nothing = () => (
  <span className="dashboard-muted" aria-hidden="true">
    –
  </span>
);
export const Loading = () => <span className="dashboard-loading" aria-hidden="true" />;

export function useBranchText() {
  const { t } = useI18n();
  return ({ branch, head }: RepositoryStatus) =>
    branch ?? (head ? t("dashboard.detachedAt", { sha: head.slice(0, 7) }) : t("branch.detachedHead"));
}

export function BranchCell({ status }: { status: RepositoryStatus | null }) {
  const { t } = useI18n();
  const branchText = useBranchText();
  if (!status) return <Loading />;
  const { branch, head } = status;
  const style = { "--lane": branch ? `var(--lane-${branchColorIndex(branch)})` : "var(--lane-muted)" } as CSSProperties;
  return (
    <span className="dashboard-branch" style={style} title={branchText(status)}>
      <Icon name="git-branch" size={12} />
      <span>{branchText(status)}</span>
      {!head && <span className="dashboard-muted">{t("dashboard.noCommitsYet")}</span>}
    </span>
  );
}

export function ChangesCell({ status }: { status: RepositoryStatus | null }) {
  const { t } = useI18n();
  if (!status) return <Loading />;
  const { bare, operation, conflicts, changes } = status;
  if (bare) return <span className="dashboard-muted">{t("dashboard.bare")}</span>;
  if (!operation && !changes) return <span className="dashboard-muted">{t("changes.noChanges")}</span>;
  return (
    <span className="dashboard-changes" title={changes ? t("groups.changesCount", { count: changes }) : undefined}>
      {operation && (
        <span className="dashboard-warning">
          {t(`dashboard.stopped.${operation === "cherry-pick" ? "cherryPick" : operation}`)}
        </span>
      )}
      {conflicts > 0 ? (
        <span className="dashboard-error">{t("groups.conflictsCount", { count: conflicts })}</span>
      ) : (
        changes > 0 && <span className="dashboard-warning">{t("groups.changesCount", { count: changes })}</span>
      )}
    </span>
  );
}

export function SyncCell({
  name,
  status,
  fetchFailed,
  expanded,
  onToggle,
}: {
  name: string;
  status: RepositoryStatus | null;
  fetchFailed: boolean;
  expanded: boolean;
  onToggle: (() => void) | null;
}) {
  const { t } = useI18n();
  if (!status) return <Loading />;
  const { bare, head, upstream, upstreamGone, ahead, behind } = status;
  if (bare || !head) return <Nothing />;
  const old =
    fetchFailed && onToggle ? (
      <button
        type="button"
        className="dashboard-old"
        aria-expanded={expanded}
        aria-label={t("dashboard.showFetchError", { name })}
        title={t("dashboard.fetchFailedHint")}
        onClick={onToggle}
      >
        <Icon name="triangle-alert" size={12} />
      </button>
    ) : (
      fetchFailed &&
      upstream && (
        <span className="dashboard-old" title={t("dashboard.fetchFailedHint")}>
          <Icon name="triangle-alert" size={12} />
          <span className="sr-only">{t("dashboard.fetchFailedHint")}</span>
        </span>
      )
    );
  if (!upstream)
    return (
      <span className="dashboard-sync">
        <span className="dashboard-muted">{t("dashboard.notTracked")}</span>
        {onToggle && old}
      </span>
    );
  if (upstreamGone)
    return (
      <span className="dashboard-sync" title={t("dashboard.upstreamDeletedHint", { upstream })}>
        <span className="dashboard-muted">{t("dashboard.upstreamDeleted")}</span>
        {onToggle && old}
      </span>
    );
  const count = (arrow: string, className: string, label: string) => (
    <span className={className} title={label}>
      <span aria-hidden="true">{arrow}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
  return (
    <span className="dashboard-sync" title={upstream}>
      {ahead > 0 && behind > 0 && <span className="dashboard-warning">{t("dashboard.diverged")}</span>}
      {ahead > 0 && count(`↑${ahead}`, "dashboard-ahead", t("push.commitsToPush", { count: ahead }))}
      {behind > 0 && count(`↓${behind}`, "dashboard-behind", t("pull.commitsToPull", { count: behind }))}
      {!ahead && !behind && <span className="dashboard-muted">{t("dashboard.upToDate")}</span>}
      {old}
    </span>
  );
}

export function FetchedCell({
  status,
  fetching,
  failed,
  expanded,
  onToggle,
}: {
  status: RepositoryStatus | null;
  fetching: boolean;
  failed: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t, locale } = useI18n();
  if (fetching) return <span className="dashboard-muted">{t("dashboard.fetching")}</span>;
  if (failed)
    return (
      <button type="button" className="dashboard-failed" aria-expanded={expanded} onClick={onToggle}>
        {t("dashboard.fetchFailed")}
      </button>
    );
  if (!status) return <Loading />;
  if (!status.lastFetch) return <span className="dashboard-muted">{t("repository.neverFetched")}</span>;
  const time = formatRelativeTime(status.lastFetch.at * 1000, locale);
  return (
    <span className="dashboard-muted">
      {status.lastFetch.failed ? t("environments.fetchFailedAt", { time }) : time}
    </span>
  );
}
