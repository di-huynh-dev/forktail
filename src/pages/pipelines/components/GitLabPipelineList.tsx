import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import { PipelineFilterBar, PipelineListEmpty, PipelinePagination, PipelineSearch } from "./PipelineListControls";
import Skeleton from "@/core/components/feedback/Skeleton";
import {
  activeStatus,
  type Pipeline,
  type PipelineDetail,
  type PipelineJob,
  type PipelinePage,
} from "@/core/gitlab/gitlab";
import { isPipelineWatched } from "../services/gitlab-notifications";
import { Status, type PipelineFilter } from "./PipelineShared";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";

export function GitLabPipelineList({
  filter,
  branch,
  writeBusy,
  choose,
  search,
  setSearch,
  rows,
  list,
  readBusy,
  visibleItems,
  detail,
  finishedDetails,
  targetKey,
  selected,
  setChosen,
  setLogSelection,
  toggleWatch,
  pageNumber,
  busy,
  setPageNumber,
  remoteFooter,
}: {
  filter: PipelineFilter;
  branch: string | null;
  writeBusy: boolean;
  choose: (next: PipelineFilter) => void;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  rows: RefObject<HTMLDivElement | null>;
  list: { key: string; page: PipelinePage; updated: Date } | null;
  readBusy: boolean;
  visibleItems: Pipeline[];
  detail: PipelineDetail | null;
  finishedDetails: RefObject<Map<string, PipelineDetail>>;
  targetKey: string;
  selected: number | null;
  setChosen: Dispatch<SetStateAction<number | null>>;
  setLogSelection: Dispatch<SetStateAction<{ target: string; pipeline: number; job: PipelineJob } | null>>;
  toggleWatch: (item: Pipeline, titleOverride?: string | null) => void;
  pageNumber: number;
  busy: boolean;
  setPageNumber: Dispatch<SetStateAction<number>>;
  remoteFooter: ReactNode;
}) {
  const { t, locale } = useI18n();
  return (
    <nav className="pipelines-list" aria-label={t("pipelines.list")}>
      <div className="pipelines-sidebar-controls">
        <PipelineFilterBar filter={filter} branch={branch} disabled={writeBusy} onChoose={choose} />
        <PipelineSearch search={search} onSearch={setSearch} />
      </div>
      <div className="pipelines-rows" ref={rows}>
        {!list && readBusy && <Skeleton rows={6} label={t("pipelines.loading")} />}
        {visibleItems.map((item) => {
          const cachedDetail =
            detail?.pipeline.id === item.id ? detail : finishedDetails.current.get(`${targetKey}|${item.id}`);
          const rowJobs = cachedDetail
            ? [...cachedDetail.jobs, ...cachedDetail.triggers].sort((a, b) => a.id - b.id).slice(0, 12)
            : null;
          const canWatch = activeStatus(item.status);
          const watched = canWatch && !!targetKey && isPipelineWatched(targetKey, item.id);
          return (
            <div
              className={`pipeline-row-wrap${canWatch ? " has-bell" : ""}${watched ? " is-watched" : ""}`}
              key={item.id}
            >
              <button
                type="button"
                className="pipeline-row"
                aria-pressed={selected === item.id}
                disabled={writeBusy}
                onClick={() => {
                  setChosen(item.id);
                  setLogSelection(null);
                }}
              >
                <span className="pipeline-row-status">
                  <Status status={item.status} compact size={14} />
                </span>
                <span className="pipeline-row-text">
                  {item.title ? (
                    <span className="pipeline-row-title" title={item.title}>
                      {item.title}
                    </span>
                  ) : (
                    <span className="pipeline-row-ref">{item.ref}</span>
                  )}
                  <small>
                    <span className="pipeline-row-meta">
                      {item.title && <code className="pipeline-ref-tag">{item.ref}</code>}
                      <span className="pipeline-row-id">
                        #{item.iid ?? item.id} · {item.sha.slice(0, 7)}
                      </span>
                    </span>
                    <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString(locale)}>
                      {formatRelativeTime(Date.parse(item.created_at), locale)}
                    </time>
                  </small>
                  {rowJobs && rowJobs.length > 0 && (
                    <span className="pipeline-row-pips" aria-hidden="true">
                      {rowJobs.map((j) => (
                        <span
                          key={j.id}
                          className="pipeline-row-pip"
                          data-status={j.downstream_pipeline?.status ?? j.status}
                        />
                      ))}
                    </span>
                  )}
                </span>
              </button>
              {canWatch && (
                <button
                  type="button"
                  className={`icon-button pipeline-row-bell${watched ? " is-watched" : ""}`}
                  aria-pressed={watched}
                  aria-label={t(watched ? "pipelines.notify.stopWatching" : "pipelines.notify.watchPipeline")}
                  title={t(watched ? "pipelines.notify.stopWatching" : "pipelines.notify.watchPipeline")}
                  onClick={() => toggleWatch(item)}
                >
                  <Icon name="bell" size={12} />
                </button>
              )}
            </div>
          );
        })}
        <PipelineListEmpty
          loaded={!!list}
          total={list?.page.items.length ?? 0}
          shown={visibleItems.length}
          filter={filter}
          branch={branch}
          search={search}
          onShowAll={() => choose("all")}
          onClearSearch={() => setSearch("")}
        />
      </div>
      <footer className="pipelines-footer">
        <PipelinePagination
          pageNumber={pageNumber}
          nextPage={list?.page.nextPage}
          busy={busy}
          onPage={(page) => {
            setPageNumber(page);
            setChosen(null);
            setLogSelection(null);
          }}
        />
        {remoteFooter}
      </footer>
    </nav>
  );
}
