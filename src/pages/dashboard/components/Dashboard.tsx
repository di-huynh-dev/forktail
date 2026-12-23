import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { modifierKey } from "@/core/components/command-palette/CommandPalette";
import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type {
  DashboardEditor,
  DashboardGroup,
  DashboardSources,
  DashboardView,
  RowActions,
} from "../types/dashboard.types";
import { everyGroup, filterCounts, initialView, shownGroups, shownPaths } from "../utils/shown";
import DashboardFilters from "./DashboardFilters";
import DashboardTable from "./DashboardTable";
import "./Dashboard.css";

const ungrouped = "";

export default function Dashboard({
  active,
  groups,
  view,
  updatedAt,
  connected,
  notice,
  progress,
  editors,
  actions,
  onView,
  onRefresh,
  onAdd,
  onOpenRepository,
  onPull,
  onConnect,
}: {
  active: boolean;
  groups: DashboardGroup[];
  view: DashboardView;
  updatedAt: number | null;
  connected: DashboardSources;
  notice: string | null;
  progress: { done: number; total: number } | null;
  editors: DashboardEditor[];
  actions: RowActions;
  onView: (change: Partial<DashboardView>) => void;
  onRefresh: () => void;
  onAdd: () => void;
  onOpenRepository: () => void;
  onPull: (paths: string[]) => void;
  onConnect: () => void;
}) {
  const { t, message, locale } = useI18n();
  const titleId = useId();
  const page = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const total = shownPaths(groups).length;
  const shown = shownGroups(groups, view);
  const paths = shownPaths(shown);
  const counts = filterCounts(groups, view);
  const { filter } = view;
  const source = filter === "pipelines" || filter === "review" ? filter : null;

  useEffect(() => {
    if (!active) return;
    const keys = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey || document.querySelector("dialog[open]")) return;
      const typing = event.target instanceof Element && event.target.closest("input, textarea, select");
      const find = (modifierKey === "⌘" ? event.metaKey : event.ctrlKey) && event.key.toLowerCase() === "f";
      const slash = event.key === "/" && !event.metaKey && !event.ctrlKey && !typing;
      if (!find && !slash) return;
      event.preventDefault();
      search.current?.focus();
      search.current?.select();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [active]);

  useEffect(() => {
    if (active && !document.querySelector("dialog[open]")) page.current?.focus({ preventScroll: true });
  }, [active]);
  const inside = useRef(false);
  useEffect(() => {
    if (!active || !inside.current || document.activeElement !== document.body) return;
    if (!document.querySelector("dialog[open]")) page.current?.focus({ preventScroll: true });
  });
  const focusFirst = (event: KeyboardEvent) => {
    event.preventDefault();
    page.current?.querySelector<HTMLElement>("[data-dashboard-name]")?.focus();
  };

  const searchKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && view.search) {
      event.preventDefault();
      onView({ search: "" });
    }
    if (event.key === "ArrowDown") focusFirst(event);
  };

  const nothing = () => {
    if (!total)
      return (
        <div className="dashboard-empty">
          <Icon name="layers" size={20} />
          <h2>{t("dashboard.none")}</h2>
          <p>{t("dashboard.noneHint")}</p>
          <div>
            <button type="button" className="primary" onClick={onAdd}>
              {t("dashboard.add")}
            </button>
            <button type="button" onClick={onOpenRepository}>
              {t("dashboard.openRepository")}
            </button>
          </div>
        </div>
      );
    if (source && !connected[source])
      return (
        <div className="dashboard-empty">
          <p>{t(`dashboard.connect.${source}`)}</p>
          <button type="button" onClick={onConnect}>
            {t("dashboard.connect")}
          </button>
        </div>
      );
    if (counts.all.count && !counts[filter].complete) return <Skeleton rows={3} label={t("common.loading")} />;
    const { unknown } = counts[filter];
    if (counts.all.count && unknown)
      return (
        <div className="dashboard-empty">
          <p>{t("dashboard.unread", { count: unknown })}</p>
          <button type="button" onClick={onRefresh}>
            {t("common.retry")}
          </button>
        </div>
      );
    const narrowed = counts.all.count > 0 && counts.all.count < total;
    return (
      <div className="dashboard-empty">
        <p>
          {view.search.trim() && !counts.all.count
            ? t("dashboard.noMatch", { search: view.search.trim() })
            : narrowed
              ? t("dashboard.empty.narrowed", { count: counts.all.count })
              : t(`dashboard.empty.${filter}`)}
        </p>
        <button type="button" onClick={() => (counts.all.count ? onView(initialView) : onView({ search: "" }))}>
          {counts.all.count ? t("dashboard.showAll") : t("dashboard.clearSearch")}
        </button>
      </div>
    );
  };

  return (
    <section
      ref={page}
      className="dashboard"
      aria-labelledby={titleId}
      tabIndex={-1}
      onFocus={() => {
        inside.current = true;
      }}
      onBlur={(event) => {
        if (event.target.isConnected && !event.target.matches(":disabled")) inside.current = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" && event.target === event.currentTarget) focusFirst(event);
      }}
    >
      <header className="dashboard-header">
        <h1 id={titleId}>{t("dashboard.title")}</h1>
        {total > 0 && (
          <button type="button" className="dashboard-updated" title={t("dashboard.refreshHint")} onClick={onRefresh}>
            {updatedAt
              ? t("dashboard.updated", {
                  time: new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(updatedAt),
                })
              : t("dashboard.reading")}
          </button>
        )}
        {total > 0 && (
          <div className="dashboard-commands">
            <button type="button" onClick={onAdd}>
              <Icon name="plus" size={14} />
              {t("dashboard.add")}
            </button>
            <button
              type="button"
              disabled={!!progress || !paths.length}
              title={t("dashboard.fetchHint")}
              onClick={() => actions.onFetch(paths)}
            >
              <Icon name="refresh-cw" size={14} />
              {progress
                ? t("dashboard.fetchingCount", { done: progress.done, total: progress.total })
                : paths.length && paths.length < total
                  ? t("dashboard.fetchShown", { count: paths.length })
                  : t("dashboard.fetchAll")}
            </button>
            <button
              type="button"
              disabled={!paths.length}
              title={t("dashboard.pullHint")}
              onClick={() => onPull(paths)}
            >
              <Icon name="arrow-down-to-line" size={14} />
              {paths.length && paths.length < total
                ? t("dashboard.pullShown", { count: paths.length })
                : t("dashboard.pull")}
            </button>
          </div>
        )}
      </header>
      {total > 0 && (
        <div className="dashboard-tools">
          <label className="dashboard-search">
            <Icon name="search" size={14} />
            <input
              ref={search}
              type="search"
              value={view.search}
              aria-label={t("dashboard.search")}
              placeholder={t("dashboard.search")}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => onView({ search: event.target.value })}
              onKeyDown={searchKeys}
            />
          </label>
          <DashboardFilters
            counts={counts}
            connected={connected}
            filter={filter}
            onFilter={(next) => onView({ filter: next })}
          />
          {groups.length > 1 && (
            <select
              aria-label={t("dashboard.group")}
              value={view.group ?? ungrouped}
              onChange={(event) => onView({ group: event.target.value || null })}
            >
              <option value={everyGroup}>{t("dashboard.allGroups")}</option>
              {groups.map(({ id, name }) => (
                <option key={id ?? ungrouped} value={id ?? ungrouped}>
                  {name ?? t("groups.ungrouped")}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {notice && total > 0 && (
        <p className="dashboard-notice" role="alert">
          <Icon name="triangle-alert" size={14} />
          <span>{t("dashboard.notice", { error: message(notice) })}</span>
          <button type="button" onClick={onRefresh}>
            {t("common.retry")}
          </button>
        </p>
      )}
      <p className="sr-only" role="status">
        {total > 0 ? t("dashboard.shown", { shown: paths.length, count: total }) : ""}
      </p>
      <div className="dashboard-body">
        {shown.length > 0 ? <DashboardTable groups={shown} editors={editors} actions={actions} /> : nothing()}
      </div>
    </section>
  );
}
