import { Fragment, useState } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import Skeleton from "@/core/components/feedback/Skeleton";
import { wordingKey, type HostWording } from "@/core/hosting/wording";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type {
  Comparison,
  EnvironmentDetail,
  EnvironmentRepository,
  EnvironmentRow,
  EnvironmentStatus,
  Promotion,
  WaitingRequests,
} from "../types/environments.types";
import { profileOf, type ProjectProfile, type ProjectProfiles } from "@/core/environments/project-profiles";
import ProjectProfileEditor from "./ProjectProfileEditor";
import "./EnvironmentTable.css";

const shownRequests = 3;
const sides = {
  pendingStaging: ["development", "staging"],
  pendingProduction: ["staging", "production"],
  missingInDevelopment: ["production", "development"],
} as const satisfies Record<Comparison, readonly ["development" | "staging" | "production", string]>;

export default function EnvironmentTable({
  repositories,
  rows,
  detail,
  fetching,
  onToggle,
  onProduction,
  onRetry,
  profiles,
  onSave,
  saveError,
  waiting = {},
  hostOf = () => "gitlab",
  onOpenRequest,
  onPromote,
}: {
  repositories: EnvironmentRepository[];
  rows: Record<string, EnvironmentRow>;
  detail: EnvironmentDetail | null;
  fetching: boolean;
  onToggle: (path: string, comparison: Comparison) => void;
  onProduction: (path: string, branch: string) => void;
  profiles: ProjectProfiles;
  saveError: string | null;
  onSave: (path: string, profile: ProjectProfile | null) => boolean;
  onRetry: (path: string) => void;
  waiting?: WaitingRequests;
  hostOf?: (path: string) => HostWording;
  onOpenRequest?: (path: string, iid: number) => void;
  onPromote?: (path: string, promotion: Promotion) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const { t, message, locale } = useI18n();
  const worded = (path: string, key: string) => wordingKey(hostOf(path), key);
  const missing = (status: EnvironmentStatus, comparison: Comparison) => {
    const side = sides[comparison].find((name) => !status[name]);
    if (side === "development") return t("environments.noDevelopment");
    return side === "staging" ? t("environments.noStaging") : t("environments.noProduction");
  };
  const describe = (status: EnvironmentStatus, comparison: Comparison) => {
    const [source, target] = sides[comparison];
    return t("environments.commitsMissing", {
      count: status[comparison] ?? 0,
      source: status[source] ?? "",
      target: status[target] ?? "",
    });
  };
  const requestsOf = (path: string, status: EnvironmentStatus, comparison: Comparison) => {
    const [source, target] = sides[comparison];
    return (waiting[path] ?? []).filter(
      (request) =>
        !!status[source] && request.source === status[source] && !!status[target] && request.target === status[target],
    );
  };
  const promotion = (repository: EnvironmentRepository, status: EnvironmentStatus, comparison: Comparison) => {
    const [from, to] = sides[comparison];
    const source = status[from];
    const target = status[to];
    if (!onPromote || comparison === "missingInDevelopment" || !source || !target || source === target) return null;
    const requests = requestsOf(repository.path, status, comparison);
    if (requests.length)
      return requests.map(({ iid, title }) => (
        <button
          key={iid}
          type="button"
          className="environment-promote"
          title={title}
          onClick={() => onOpenRequest?.(repository.path, iid)}
        >
          {t(worded(repository.path, "mergeRequests.compose.view"), { iid })}
        </button>
      ));
    if (status[comparison] === 0) return null;
    const picked = to === "staging" && profileOf(profiles, repository.path)?.stagingMode === "pick";
    const hint = t(picked ? "environments.promotePick" : worded(repository.path, "mergeRequests.promoteHint"), {
      source,
      target,
    });
    return (
      <button
        type="button"
        className="environment-promote"
        title={hint}
        aria-label={`${repository.name}: ${hint}`}
        onClick={() => onPromote(repository.path, { remote: status.remote, ...(picked ? {} : { source }), target })}
      >
        {t("environments.promote")}
      </button>
    );
  };
  const count = (repository: EnvironmentRepository, status: EnvironmentStatus, comparison: Comparison) => {
    const value = status[comparison];
    if (value === null)
      return (
        <td className="environment-none" title={missing(status, comparison)}>
          <span className="environment-value" aria-hidden="true">
            –
          </span>
          <span className="sr-only">{missing(status, comparison)}</span>
        </td>
      );
    if (!value)
      return (
        <td className="environment-none" title={t("environments.upToDate")}>
          <span className="environment-cell">
            <span className="environment-value">0</span>
            {promotion(repository, status, comparison)}
          </span>
        </td>
      );
    const expanded = detail?.path === repository.path && detail.comparison === comparison;
    return (
      <td>
        <span className="environment-cell">
          <button
            type="button"
            className={`environment-count${comparison === "missingInDevelopment" ? " is-warning" : ""}`}
            aria-expanded={expanded}
            aria-label={`${repository.name}: ${describe(status, comparison)}`}
            title={describe(status, comparison)}
            onClick={() => onToggle(repository.path, comparison)}
          >
            {value}
          </button>
          {promotion(repository, status, comparison)}
        </span>
      </td>
    );
  };
  const fetched = (value: EnvironmentStatus["lastFetch"]) => {
    if (!value) return t("repository.neverFetched");
    const time = formatRelativeTime(value.at * 1000, locale);
    return value.failed ? t("environments.fetchFailedAt", { time }) : time;
  };
  const cells = (repository: EnvironmentRepository, row: EnvironmentRow | undefined) => {
    if (row?.error && !row.loading)
      return (
        <td colSpan={4}>
          <div className="environment-error" role="alert">
            <span>{message(row.error)}</span>
            <button type="button" onClick={() => onRetry(repository.path)}>
              {t("common.retry")}
            </button>
          </div>
        </td>
      );
    if (!row?.status || row.loading)
      return (
        <td colSpan={4}>
          <Skeleton rows={1} label={t("common.loading")} />
        </td>
      );
    const status = row.status;
    if (status.shallow)
      return (
        <td colSpan={4} className="profile-warning">
          {t("environments.shallow")}{" "}
          {(["pendingStaging", "pendingProduction"] as const).map((comparison) => (
            <Fragment key={comparison}>{promotion(repository, status, comparison)}</Fragment>
          ))}
        </td>
      );
    return (
      <>
        {count(repository, status, "pendingStaging")}
        {!status.production && status.productionChoices.length > 1 ? (
          <td colSpan={2} className="environment-question">
            {t("environments.chooseProduction")}
          </td>
        ) : (
          <>
            {count(repository, status, "pendingProduction")}
            {count(repository, status, "missingInDevelopment")}
          </>
        )}
        <td className="environment-fetched">{fetched(status.lastFetch)}</td>
      </>
    );
  };
  return (
    <table className="environment-table" aria-busy={fetching}>
      <thead>
        <tr>
          <th scope="col">{t("common.repository")}</th>
          <th scope="col">{t("environments.columnStaging")}</th>
          <th scope="col">{t("environments.columnProduction")}</th>
          <th scope="col" title={t("environments.columnMissingHint")}>
            {t("environments.columnMissing")}
          </th>
          <th scope="col">{t("environments.columnFetched")}</th>
        </tr>
      </thead>
      <tbody>
        {repositories.map((repository) => {
          const row = rows[repository.path];
          const status = row?.status;
          const activeProfile = profileOf(profiles, repository.path);
          const choices =
            status &&
            status.productionChoices.length > 1 &&
            !status.productionChoices.some((b) => b === status.development || b === status.staging)
              ? status.productionChoices
              : null;
          const branches = status
            ? [status.development ?? "–", status.staging ?? "–", ...(choices ? [] : [status.production ?? "–"])]
            : [];
          const inCells =
            status && onPromote
              ? (["pendingStaging", "pendingProduction"] as const).flatMap((comparison) =>
                  requestsOf(repository.path, status, comparison),
                )
              : [];
          const listed = (waiting[repository.path] ?? []).filter((request) => !inCells.includes(request));
          const showingAll = expanded === repository.path;
          const cut = !showingAll && listed.length > shownRequests + 1;
          const showAll = t("mergeRequests.showAll", { count: listed.length });
          const opened = detail?.path === repository.path && status && !row.loading ? detail : null;
          return (
            <Fragment key={repository.path}>
              <tr>
                <th scope="row" title={repository.path}>
                  <div className="profile-name">
                    <span className="environment-name">{repository.name}</span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-expanded={editing === repository.path}
                      aria-label={t("environments.editProfile", { name: repository.name })}
                      title={t("environments.editProfile", { name: repository.name })}
                      disabled={fetching}
                      onClick={() => setEditing(editing === repository.path ? null : repository.path)}
                    >
                      <Icon name="settings-2" size={14} />
                    </button>
                  </div>
                  <span className="environment-branches">
                    <span className="profile-refs" title={branches.join(" → ")}>
                      {status?.remote && <>{status.remote} · </>}
                      {branches.join(" → ")}
                    </span>
                    {choices && (
                      <span
                        className="dialog-segments"
                        role="group"
                        aria-label={t("environments.productionBranchOf", { name: repository.name })}
                      >
                        {choices.map((branch) => (
                          <button
                            key={branch}
                            type="button"
                            disabled={fetching || editing === repository.path}
                            aria-pressed={status?.production === branch}
                            onClick={() => onProduction(repository.path, branch)}
                          >
                            {branch}
                          </button>
                        ))}
                      </span>
                    )}
                  </span>
                  {(cut ? listed.slice(0, shownRequests) : listed).map(({ iid, title }, index) => (
                    <button
                      key={iid}
                      type="button"
                      className="environment-request"
                      autoFocus={showingAll && index === shownRequests}
                      title={title}
                      onClick={() => onOpenRequest?.(repository.path, iid)}
                    >
                      {t(worded(repository.path, "mergeRequests.requestWaiting"), { iid })}
                    </button>
                  ))}
                  {cut && (
                    <button
                      type="button"
                      className="environment-request"
                      aria-label={`${repository.name}: ${showAll}`}
                      onClick={() => setExpanded(repository.path)}
                    >
                      {showAll}
                    </button>
                  )}
                </th>
                {cells(repository, row)}
              </tr>
              {editing === repository.path && (
                <tr className="environment-detail">
                  <td colSpan={5}>
                    <ProjectProfileEditor
                      repository={repository}
                      profile={activeProfile}
                      busy={fetching}
                      onClose={() => setEditing(null)}
                      onSave={(value) => {
                        if (onSave(repository.path, value)) setEditing(null);
                      }}
                    />
                  </td>
                </tr>
              )}
              {saveError === repository.path && (
                <tr className="environment-detail">
                  <td colSpan={5} role="alert">
                    {t("environments.saveFailed")}
                  </td>
                </tr>
              )}
              {row?.fetchError && (
                <tr className="environment-detail">
                  <td colSpan={5}>
                    <div className="environment-error" role="alert">
                      <span>
                        <strong>{t("environments.fetchFailed")}</strong> {message(row.fetchError)}
                      </span>
                    </div>
                  </td>
                </tr>
              )}
              {opened && status && (
                <tr className="environment-detail">
                  <td colSpan={5}>
                    <div className="environment-commits">
                      <p>{describe(status, opened.comparison)}</p>
                      {opened.error ? (
                        <div className="environment-error" role="alert">
                          <span>{message(opened.error)}</span>
                        </div>
                      ) : !opened.commits ? (
                        <Skeleton rows={3} label={t("common.loading")} />
                      ) : (
                        <ul tabIndex={0} aria-label={describe(status, opened.comparison)}>
                          {opened.commits.map((commit) => (
                            <li key={commit.id}>
                              <code title={commit.id}>{commit.id.slice(0, 7)}</code>
                              <span title={commit.subject}>{commit.subject}</span>
                              <small>{commit.author}</small>
                              <small>{formatRelativeTime(commit.timestamp * 1000, locale)}</small>
                            </li>
                          ))}
                        </ul>
                      )}
                      {opened.commits && opened.commits.length < (status[opened.comparison] ?? 0) && (
                        <p>
                          {t("environments.latestOf", {
                            shown: opened.commits.length,
                            count: status[opened.comparison] ?? 0,
                          })}
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
