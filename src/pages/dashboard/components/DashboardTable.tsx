import { Fragment, useId, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { DashboardEditor, DashboardGroup, DashboardRow, RowActions } from "../types/dashboard.types";
import { nextStep, reasonText, runHealthAction } from "../utils/health";
import { popUp, rowMenuItems } from "../utils/row-menu";
import { HealthDetails } from "./HealthDetails";
import { BranchCell, ChangesCell, FetchedCell, SyncCell, useBranchText } from "./StatusCells";
import "./DashboardTable.css";

const columns = 8;
const editorIcons: Record<string, string> = { code: "code-xml", cursor: "mouse-pointer-2" };
const nameSelector = "[data-dashboard-name]";

function moveBetweenNames(event: KeyboardEvent<HTMLTableElement>) {
  const names = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(nameSelector)];
  const index = names.indexOf(event.target as HTMLButtonElement);
  const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: names.length - 1 }[event.key];
  if (index < 0 || next === undefined || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  names[next]?.focus();
}

export default function DashboardTable({
  groups,
  editors,
  actions,
}: {
  groups: DashboardGroup[];
  editors: DashboardEditor[];
  actions: RowActions;
}) {
  const { t, message } = useI18n();
  const branchText = useBranchText();
  const healthId = useId();
  const [openHealth, setOpenHealth] = useState<string[]>([]);
  const toggleHealth = (path: string) =>
    setOpenHealth((open) => (open.includes(path) ? open.filter((entry) => entry !== path) : [...open, path]));
  const [openErrors, setOpenErrors] = useState<string[]>([]);
  const toggleError = (path: string) =>
    setOpenErrors((open) => (open.includes(path) ? open.filter((entry) => entry !== path) : [...open, path]));
  const menu = (row: DashboardRow, left: number, top: number) =>
    popUp(rowMenuItems(row, editors, actions, t), left, top);
  const problem = ({ path, name, status }: DashboardRow) => (
    <td colSpan={columns - 1}>
      <div className="dashboard-problem">
        <strong>{t(`dashboard.problem.${status?.problem}`)}</strong>
        <span title={path}>{status?.problem === "unreadable" && status.error ? message(status.error) : path}</span>
        {status?.problem === "missing" && (
          <button
            type="button"
            aria-label={t("dashboard.locateNamed", { name })}
            title={t("dashboard.locateHint")}
            onClick={() => actions.onLocate(path)}
          >
            {t("dashboard.locate")}
          </button>
        )}
        {status?.problem === "unreadable" ? (
          <button type="button" aria-label={t("dashboard.readAgain", { name })} onClick={() => actions.onRetry(path)}>
            {t("common.retry")}
          </button>
        ) : (
          <button
            type="button"
            aria-label={t("dashboard.removeNamed", { name })}
            title={t("dashboard.removeHint")}
            onClick={() => actions.onRemove(path)}
          >
            {t("common.remove")}
          </button>
        )}
      </div>
    </td>
  );
  const cells = (row: DashboardRow) => {
    const { path, name, status, fetching, fetchError, pipeline, review } = row;
    return (
      <>
        <td className="dashboard-col-branch">
          <BranchCell status={status} />
        </td>
        <td>
          <ChangesCell status={status} />
        </td>
        <td>
          <SyncCell
            name={name}
            status={status}
            fetchFailed={!fetching && (!!fetchError || !!status?.lastFetch?.failed)}
            expanded={openErrors.includes(path)}
            onToggle={fetchError ? () => toggleError(path) : null}
          />
        </td>
        <td>{pipeline}</td>
        <td>{review}</td>
        <td className="dashboard-col-fetched">
          <FetchedCell
            status={status}
            fetching={fetching}
            failed={!!fetchError}
            expanded={openErrors.includes(path)}
            onToggle={() => toggleError(path)}
          />
        </td>
        <td className="dashboard-col-actions">
          <div className="dashboard-actions">
            {editors
              .filter(({ found }) => found)
              .map((editor) => {
                const label = t("dashboard.openNamedIn", { name, editor: editor.name });
                return (
                  <button
                    key={editor.id}
                    type="button"
                    className="icon-button dashboard-quick"
                    aria-label={label}
                    title={label}
                    onClick={() => actions.onEditor(path, editor)}
                  >
                    <Icon name={editorIcons[editor.id] ?? "square-pen"} size={14} />
                  </button>
                );
              })}
            <button
              type="button"
              className="icon-button dashboard-quick"
              aria-label={t("dashboard.openNamedTerminal", { name })}
              title={t("dashboard.openNamedTerminal", { name })}
              onClick={() => actions.onTerminal(path)}
            >
              <Icon name="terminal" size={14} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-haspopup="menu"
              aria-label={t("dashboard.moreNamed", { name })}
              title={t("dashboard.moreNamed", { name })}
              onClick={(event) => {
                const { left, bottom } = event.currentTarget.getBoundingClientRect();
                menu(row, left, bottom);
              }}
            >
              <Icon name="ellipsis" size={14} />
            </button>
          </div>
        </td>
      </>
    );
  };
  const line = (row: DashboardRow) => {
    const { path, name, hint, status, fetching, fetchError, details, health } = row;
    const broken = !!status?.problem;
    const explained = health.length > 0 && openHealth.includes(path);
    const detailsId = `${healthId}-${path}`;
    const stashes = health.find(({ id }) => id === "stashes");
    const next = nextStep(health);
    const nextLabel = next && t(`dashboard.why.action.${next.action!.kind}`);
    const openFromRow = (event: MouseEvent) => {
      if ((event.target as Element).closest("button") || window.getSelection()?.toString()) return;
      actions.onOpen(path);
    };
    return (
      <Fragment key={path}>
        <tr
          className={broken ? "dashboard-row is-broken" : "dashboard-row"}
          onClick={broken ? undefined : openFromRow}
          onContextMenu={(event) => {
            event.preventDefault();
            menu(row, event.clientX, event.clientY);
          }}
        >
          <th scope="row" title={path} data-branch={status && !broken ? branchText(status) : undefined}>
            <span className="dashboard-name">
              {broken ? (
                <span>{name}</span>
              ) : (
                <button type="button" data-dashboard-name onClick={() => actions.onOpen(path)}>
                  {name}
                </button>
              )}
              {hint && <span className="dashboard-muted">{hint}</span>}
              {health.length > 0 && (
                <button
                  type="button"
                  className="dashboard-why"
                  data-tone={health.some(({ tone }) => tone !== "info") ? "warning" : "info"}
                  aria-expanded={explained}
                  aria-controls={explained ? detailsId : undefined}
                  aria-label={t("dashboard.why.title", { name })}
                  title={t("dashboard.why.title", { name })}
                  onClick={() => toggleHealth(path)}
                >
                  <Icon name={health.some(({ tone }) => tone !== "info") ? "triangle-alert" : "info"} size={12} />
                </button>
              )}
              {stashes && (
                <button
                  type="button"
                  className="dashboard-why"
                  data-tone="info"
                  aria-label={t("dashboard.why.stashes", stashes.values)}
                  title={t("dashboard.why.stashes", stashes.values)}
                  onClick={() => actions.onShow(path, { kind: "stashes" })}
                >
                  <Icon name="archive" size={12} />
                  {stashes.values.count}
                </button>
              )}
              {next && (
                <button
                  type="button"
                  className="dashboard-next"
                  aria-label={t("dashboard.why.next", { action: nextLabel!, name })}
                  title={reasonText(next, t)}
                  disabled={fetching && next.action!.kind === "fetch"}
                  onClick={(event) => {
                    if (next.action!.kind === "fetch")
                      event.currentTarget.closest("tr")?.querySelector<HTMLElement>(nameSelector)?.focus();
                    runHealthAction(path, next.action!, actions);
                  }}
                >
                  {nextLabel}
                </button>
              )}
            </span>
          </th>
          {broken ? problem(row) : cells(row)}
        </tr>
        {explained && (
          <tr className="dashboard-detail">
            <td colSpan={columns}>
              <HealthDetails id={detailsId} path={path} name={name} reasons={health} actions={actions} />
            </td>
          </tr>
        )}
        {fetchError && openErrors.includes(path) && (
          <tr className="dashboard-detail">
            <td colSpan={columns}>
              <div className="dashboard-fetch-error" role="alert">
                <span>{message(fetchError)}</span>
                <button type="button" onClick={() => actions.onFetch([path])}>
                  {t("common.retry")}
                </button>
              </div>
            </td>
          </tr>
        )}
        {details && (
          <tr className="dashboard-detail">
            <td colSpan={columns}>{details}</td>
          </tr>
        )}
      </Fragment>
    );
  };
  const headed = groups.length > 1 || groups.some(({ name }) => name);
  return (
    <table className="dashboard-table" onKeyDown={moveBetweenNames}>
      <thead>
        <tr>
          <th scope="col">{t("common.repository")}</th>
          <th scope="col" className="dashboard-col-branch">
            {t("dashboard.column.branch")}
          </th>
          <th scope="col" className="dashboard-col-changes">
            {t("dashboard.column.changes")}
          </th>
          <th scope="col" className="dashboard-col-sync" title={t("dashboard.column.syncHint")}>
            {t("dashboard.column.sync")}
          </th>
          <th scope="col" className="dashboard-col-pipeline">
            {t("dashboard.column.pipeline")}
          </th>
          <th scope="col" className="dashboard-col-review">
            {t("dashboard.column.review")}
          </th>
          <th scope="col" className="dashboard-col-fetched">
            {t("environments.columnFetched")}
          </th>
          <th scope="col" className="dashboard-col-actions">
            <span className="sr-only">{t("dashboard.column.actions")}</span>
          </th>
        </tr>
      </thead>
      {groups.map(({ id, name, rows }) => (
        <tbody key={id ?? ""}>
          {headed && (
            <tr className="dashboard-group">
              <th colSpan={columns} scope="rowgroup">
                {name ?? t("groups.ungrouped")} <span>{rows.length}</span>
              </th>
            </tr>
          )}
          {rows.map(line)}
        </tbody>
      ))}
    </table>
  );
}
