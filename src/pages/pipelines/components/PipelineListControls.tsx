import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { pipelineFilters, type PipelineFilter } from "./PipelineShared";

export function PipelineFilterBar({
  filter,
  branch,
  disabled,
  onChoose,
}: {
  filter: PipelineFilter;
  branch: string | null;
  disabled: boolean;
  onChoose: (next: PipelineFilter) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="pipelines-filter" role="group" aria-label={t("pipelines.filter.label")}>
      {pipelineFilters.map(([value, label]) => (
        <button
          type="button"
          key={value}
          aria-pressed={filter === value}
          disabled={disabled || (value === "branch" && !branch)}
          title={
            value === "branch"
              ? branch
                ? `${t("pipelines.filter.currentBranch")} (${branch})`
                : t("pipelines.filter.currentBranch")
              : t(label)
          }
          onClick={() => onChoose(value)}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );
}

export function PipelineSearch({ search, onSearch }: { search: string; onSearch: (value: string) => void }) {
  const { t } = useI18n();
  return (
    <label className="pipelines-search">
      <Icon name="search" size={12} />
      <input
        type="text"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        placeholder={t("pipelines.searchPlaceholder")}
        aria-label={t("pipelines.searchPlaceholder")}
        autoComplete="off"
        spellCheck={false}
      />
      {search && (
        <button
          type="button"
          className="icon-button pipelines-search-clear"
          onClick={() => onSearch("")}
          aria-label={t("pipelines.searchClear")}
          title={t("pipelines.searchClear")}
        >
          <Icon name="x" size={11} />
        </button>
      )}
    </label>
  );
}

export function PipelineListEmpty({
  loaded,
  total,
  shown,
  filter,
  branch,
  search,
  onShowAll,
  onClearSearch,
}: {
  loaded: boolean;
  total: number;
  shown: number;
  filter: PipelineFilter;
  branch: string | null;
  search: string;
  onShowAll: () => void;
  onClearSearch: () => void;
}) {
  const { t } = useI18n();
  if (!loaded || shown > 0) return null;
  if (!total) {
    return (
      <div className="pipelines-empty">
        <p>{filter === "branch" && branch ? t("pipelines.noneOnBranch", { branch }) : t("pipelines.noneForFilters")}</p>
        {filter !== "all" && (
          <button type="button" onClick={onShowAll}>
            {t("common.showAll")}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="pipelines-empty">
      <p>{t("common.noResultsFor", { query: search })}</p>
      <button type="button" onClick={onClearSearch}>
        {t("pipelines.searchClear")}
      </button>
    </div>
  );
}

export function PipelinePagination({
  pageNumber,
  nextPage,
  busy,
  onPage,
}: {
  pageNumber: number;
  nextPage: number | null | undefined;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  if (pageNumber <= 1 && !nextPage) return null;
  return (
    <div className="pipelines-pagination">
      <button type="button" disabled={busy || pageNumber <= 1} onClick={() => onPage(pageNumber - 1)}>
        {t("common.previous")}
      </button>
      <span>{t("pipelines.page", { number: pageNumber })}</span>
      <button
        type="button"
        disabled={busy || !nextPage}
        onClick={() => {
          if (nextPage) onPage(nextPage);
        }}
      >
        {t("common.next")}
      </button>
    </div>
  );
}
