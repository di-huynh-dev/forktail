import { PipelineFilterBar, PipelineListEmpty, PipelinePagination, PipelineSearch } from "./PipelineListControls";
import Skeleton from "@/core/components/feedback/Skeleton";
import {
  normalizeGitHubStatus,
  type GitHubJob,
  type GitHubRun,
  type GitHubRunDetail,
  type GitHubRunPage,
  type GitHubWorkflow,
} from "@/core/github/github";
import { Status, type PipelineFilter } from "./PipelineShared";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";

export function GitHubRunList({
  filter,
  branch,
  writeBusy,
  chooseFilter,
  repoWorkflows,
  workflowFilter,
  setWorkflowFilter,
  setPageNumber,
  setChosen,
  setLogSelection,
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
  pageNumber,
  busy,
  remoteFooter,
}: {
  filter: PipelineFilter;
  branch: string | null;
  writeBusy: boolean;
  chooseFilter: (next: PipelineFilter) => void;
  repoWorkflows: GitHubWorkflow[];
  workflowFilter: number | null;
  setWorkflowFilter: Dispatch<SetStateAction<number | null>>;
  setPageNumber: Dispatch<SetStateAction<number>>;
  setChosen: Dispatch<SetStateAction<number | null>>;
  setLogSelection: Dispatch<SetStateAction<{ target: string; runId: number; job: GitHubJob } | null>>;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  rows: RefObject<HTMLDivElement | null>;
  list: { key: string; page: GitHubRunPage; updated: Date } | null;
  readBusy: boolean;
  visibleItems: GitHubRun[];
  detail: GitHubRunDetail | null;
  finishedDetails: RefObject<Map<string, GitHubRunDetail>>;
  targetKey: string;
  selected: number | null;
  pageNumber: number;
  busy: boolean;
  remoteFooter: ReactNode;
}) {
  const { t, locale } = useI18n();
  return (
    <nav className="pipelines-list" aria-label={t("pipelines.list")}>
      <div className="pipelines-sidebar-controls">
        <PipelineFilterBar filter={filter} branch={branch} disabled={writeBusy} onChoose={chooseFilter} />
        {repoWorkflows.length > 1 && (
          <select
            className="pipelines-workflow-select"
            aria-label={t("github.filterByWorkflow")}
            disabled={writeBusy}
            value={workflowFilter ?? ""}
            onChange={(event) => {
              const raw = event.target.value;
              setWorkflowFilter(raw ? Number(raw) : null);
              setPageNumber(1);
              setChosen(null);
              setLogSelection(null);
            }}
          >
            <option value="">{t("github.allWorkflows", { count: repoWorkflows.length })}</option>
            {repoWorkflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.name}
              </option>
            ))}
          </select>
        )}
        <PipelineSearch search={search} onSearch={setSearch} />
      </div>

      <div className="pipelines-rows" ref={rows}>
        {!list && readBusy && <Skeleton rows={6} label={t("pipelines.loading")} />}
        {visibleItems.map((item) => {
          const itemStatus = normalizeGitHubStatus(item.status, item.conclusion);
          const cachedDetail =
            detail?.run.id === item.id ? detail : finishedDetails.current.get(`${targetKey}|${item.id}`);
          const rowJobs = cachedDetail ? cachedDetail.jobs.slice(0, 12) : null;
          return (
            <button
              type="button"
              className="pipeline-row"
              key={item.id}
              aria-pressed={selected === item.id}
              disabled={writeBusy}
              onClick={() => {
                setChosen(item.id);
                setLogSelection(null);
              }}
            >
              <span className="pipeline-row-status">
                <Status status={itemStatus} compact size={14} />
              </span>
              <span className="pipeline-row-text">
                <span className="pipeline-row-title" title={item.title ?? item.workflow_name}>
                  {item.title ?? item.workflow_name}
                </span>
                <small>
                  <span className="pipeline-row-meta">
                    <span className="pipeline-workflow-tag" title={item.workflow_name}>
                      {item.workflow_name}
                    </span>
                    {item.ref && <code className="pipeline-ref-tag">{item.ref}</code>}
                    <span className="pipeline-row-id">#{item.run_number}</span>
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
                        data-status={normalizeGitHubStatus(j.status, j.conclusion)}
                      />
                    ))}
                  </span>
                )}
              </span>
            </button>
          );
        })}
        <PipelineListEmpty
          loaded={!!list}
          total={list?.page.items.length ?? 0}
          shown={visibleItems.length}
          filter={filter}
          branch={branch}
          search={search}
          onShowAll={() => chooseFilter("all")}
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
