import { useI18n } from "@/core/i18n/i18n";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { refBadgeWidth } from "../utils/ref-labels";
import { fitGraphColumns, type GraphColumnId } from "../utils/graph-columns";
import { type MenuOptions } from "@tauri-apps/api/menu";
import { folderName, isWorktreeNode, type Worktree } from "@/core/git/worktrees";
import { branchColorIndex, selectCommits } from "@/core/git/graph";
import { ignoresShortcuts, modifierKey, nextItemIndex } from "@/core/utils/keyboard";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import CopyButton from "@/core/components/button/CopyButton";
import GraphAvatar from "./GraphAvatar";
import { formatRelativeTime, timePeriod } from "@/core/utils/relative-time";
import { setGraphPreferences, useGraphPreferences, type GraphPreferences } from "@/core/preferences/graph-preferences";
import {
  type Commit,
  type GitRef,
  type History,
  type ResetMode,
  type StashAction,
  type WorktreeSource,
} from "@/core/types/git.types";
import { RefBadge, RefList } from "./RefBadges";
import {
  autoMerge,
  colors,
  emptyHiddenBranches,
  emptyLitIds,
  emptyWorktrees,
  fullDateFormatFor,
  headerCapWidth,
  initialRows,
  multiSelectKey,
  overscanRows,
  readMultiSelectLearned,
  rowHeights,
  sideOpacity,
} from "../utils/graph-rendering";
import { useOffscreenStrands } from "../hooks/use-offscreen-strands";
import { GraphCanvas } from "./GraphCanvas";
import { useGraphModel } from "../hooks/use-graph-model";
import { useGraphMenus } from "../hooks/use-graph-menus";
import { useGraphColumns } from "../hooks/use-graph-columns";
import { GraphHeader } from "./GraphHeader";

export const CommitGraph = memo(function CommitGraph({
  branchMenuItems,
  onStashAction,
  stashDisabled = false,
  onCheckoutRef,
  onMerge,
  mergeItems,
  mergeDisabled = false,
  active = true,
  history,
  selected,
  worktreeSelected = false,
  onSelect,
  onWorktree,
  onCreateBranch,
  onCherryPick,
  onRevert,
  onRebase,
  onReword,
  onSquash,
  onDrop,
  onExplain,
  commitOperationDisabled,
  branchDisabled = false,
  showTags = true,
  showStashes = true,
  hiddenBranches = emptyHiddenBranches,
  columnMenuExtras = [],
  repositoryPath = "",
  avatars = false,
  authorAvatars = {},
  onToggleAvatars,
  compact = false,
  onCheckoutCommit,
  onTag,
  onTagMenu,
  onReset,
  onLoadMore,
  matches = null,
  tools,
  worktrees = emptyWorktrees,
  onOpenWorktree,
  onCreateWorktree,
}: {
  branchMenuItems?: (kind: "local" | "remote", name: string) => MenuOptions["items"];
  worktrees?: Worktree[];
  onOpenWorktree?: (path: string) => void;
  onCreateWorktree?: (source: WorktreeSource) => void;
  matches?: Set<string> | null;
  tools?: ReactNode;
  onStashAction?: (id: string, action: StashAction) => void;
  stashDisabled?: boolean;
  onCheckoutRef?: (reference: GitRef) => void;
  onMerge?: (reference: GitRef, x: number, y: number) => void;
  mergeItems?: (reference: GitRef) => NonNullable<MenuOptions["items"]>;
  mergeDisabled?: boolean;
  compact?: boolean;
  onCheckoutCommit?: (id: string) => void;
  onTag?: (id: string) => void;
  onTagMenu?: (name: string, x: number, y: number) => void;
  onReset?: (id: string, mode: ResetMode) => void;
  onLoadMore?: () => void;
  avatars?: boolean;
  authorAvatars?: Record<string, string>;
  onToggleAvatars?: () => void;
  active?: boolean;
  repositoryPath?: string;
  showTags?: boolean;
  showStashes?: boolean;
  hiddenBranches?: string[];
  columnMenuExtras?: NonNullable<MenuOptions["items"]>;
  history: History;
  selected: string | null;
  worktreeSelected?: boolean;
  onSelect: (id: string) => void;
  onWorktree?: () => void;
  onCreateBranch?: (id: string) => void;
  onCherryPick?: (commits: Commit[]) => void;
  onRevert?: (commit: Commit) => void;
  onRebase?: (onto: string, interactive: boolean) => void;
  onReword?: (id: string) => void;
  onSquash?: (ids: string[]) => void;
  onDrop?: (ids: string[], onto: string) => void;
  onExplain?: (ids: string[]) => void;
  commitOperationDisabled?: boolean;
  branchDisabled?: boolean;
}) {
  const { t, locale, message } = useI18n();
  const rowHeight = compact ? rowHeights.compact : rowHeights.regular;
  // Author photos need room; plain nodes sit on narrow lanes so lines stay easy to follow.
  const laneWidth = avatars ? 34 : 20,
    laneStart = avatars ? 20 : 12,
    nodeRadius = avatars ? 4 : 3.5;
  const x = (lane: number) => laneStart + lane * laneWidth;
  const [hoverStrand, setHoverStrand] = useState<number | null>(null);
  const [hoverRow, setHoverRow] = useState<number | null>(null);
  // Graph aids someone may not want; each one can be switched off from the header menu or Settings › Graph.
  const aids = useGraphPreferences(),
    timeSeparators = aids.timeSeparators;
  const toggleAid = (key: keyof GraphPreferences) => setGraphPreferences({ [key]: !aids[key] });
  // Only the rows near the viewport are rendered; spacer rows keep the scroll height.
  const [viewport, setViewport] = useState({ top: 0, height: 0, width: 0 });
  const {
    columns,
    setColumns,
    setColumnOrder,
    columnDrag,
    setColumnDrag,
    dragging,
    columnAnnouncement,
    headerRef,
    resize,
    visible,
    moveColumn,
  } = useGraphColumns({ repositoryPath });
  const [picked, setPicked] = useState<{ ids: string[]; anchor: string } | null>(null);
  const stashIds = useMemo(
    () => new Set(history.refs.filter((reference) => reference.kind === "stash").map((reference) => reference.target)),
    [history.refs],
  );
  const { order, orderSet } = useMemo(() => {
    const list = history.commits.filter((commit) => !stashIds.has(commit.id)).map((commit) => commit.id);
    return { order: list, orderSet: new Set(list) };
  }, [history.commits, stashIds]);
  const pickedIds = useMemo(
    () =>
      selected && picked?.ids.includes(selected)
        ? picked.ids.filter((id) => orderSet.has(id))
        : selected
          ? [selected]
          : [],
    [selected, picked, orderSet],
  );
  const pickedSet = useMemo(() => new Set(pickedIds), [pickedIds]);
  const [multiSelectLearned, setMultiSelectLearned] = useState(readMultiSelectLearned);
  useEffect(() => {
    if (multiSelectLearned || pickedIds.length < 2) return;
    setMultiSelectLearned(true);
    try {
      localStorage.setItem(multiSelectKey, "1");
    } catch {
      /* The hint comes back next session. */
    }
  }, [multiSelectLearned, pickedIds.length]);
  useEffect(() => {
    if (!selected || !picked?.ids.includes(selected)) setPicked(null);
  }, [selected]);
  function selectCommit(id: string, event?: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }) {
    const next = selectCommits(
      pickedIds.length ? { ids: pickedIds, anchor: picked?.anchor ?? selected! } : null,
      id,
      order,
      !!event && (event.metaKey || event.ctrlKey),
      !!event?.shiftKey,
    );
    setPicked(next);
    onSelect(next.ids.includes(id) ? id : next.ids[next.ids.length - 1]);
  }
  const fullDateFormat = fullDateFormatFor(locale);
  const wip = history.wip;
  const dirty = !!wip && wip.files > 0;
  const wipSelected = worktreeSelected && selected === null;
  const {
    nodes,
    lead,
    worktreeByNode,
    head,
    focusedIds,
    layout,
    positions,
    strandTips,
    allRefs,
    names,
    refsByTarget,
    syncs,
  } = useGraphModel({ history, worktrees, hiddenBranches, showTags, showStashes, aids });
  const capWidth = tools ? headerCapWidth(hiddenBranches.length > 0 || !showTags || !showStashes) : 0;
  // The saved widths are preferences: the columns are fitted to the panel so Author and When stay on screen.
  const fit = fitGraphColumns(
    visible.map((column) => column.id),
    columns,
    viewport.width,
    capWidth,
    x(layout.lanes - 1) + 16,
  );
  const shown = visible.filter((column) => fit.widths[column.id] !== undefined);
  const {
    menuError,
    setMenuError,
    currentRef,
    refDragHandlers,
    showCommitMenu,
    showRefMenu,
    showStashMenu,
    showColumnMenu,
  } = useGraphMenus({
    active,
    dragging,
    setColumnDrag,
    history,
    onMerge,
    mergeDisabled,
    onCreateBranch,
    onCherryPick,
    onRevert,
    onRebase,
    onExplain,
    pickedIds,
    stashIds,
    setPicked,
    picked,
    onSelect,
    onDrop,
    commitOperationDisabled,
    onReset,
    onCheckoutCommit,
    branchDisabled,
    onTag,
    onCreateWorktree,
    mergeItems,
    onReword,
    onSquash,
    branchMenuItems,
    onStashAction,
    stashDisabled,
    columns,
    setColumns,
    setColumnOrder,
    fit,
    onToggleAvatars,
    avatars,
    timeSeparators,
    toggleAid,
    aids,
    columnMenuExtras,
  });
  // Period labels sit in the When column, whose short text leaves room; the Commit column takes them only when When is hidden.
  const periodInDate = shown.some((column) => column.id === "date");
  const widthOf = (id: GraphColumnId) => fit.widths[id] ?? columns[id].width;
  // Unnamed strands (merged branches, detached work) stay grey so color only marks what has a name.
  const paint = (strand: number) => {
    const name = names.get(strand);
    return name === undefined ? "var(--lane-muted)" : colors[branchColorIndex(name, colors.length)];
  };
  const refWidths = (target: string) =>
    (refsByTarget.get(target) ?? []).map((reference) =>
      refBadgeWidth(reference.name, reference.kind === "local" ? syncs.get(reference.name) : undefined),
    );
  // Hovering a row lights its branch: the strand itself plus the commits where it forks off and merges back.
  const litIds = useMemo(() => {
    if (hoverStrand === null) return emptyLitIds;
    const ids = new Set<string>();
    for (let index = 0; index < layout.rows.length; index++) {
      const row = layout.rows[index];
      if (row.color === hoverStrand) ids.add(nodes[index].id);
      for (let parentIndex = 0; parentIndex < row.parents.length; parentIndex++) {
        if (row.parents[parentIndex].color === hoverStrand) {
          ids.add(nodes[index].id);
          ids.add(nodes[index].parents[parentIndex]);
        }
      }
    }
    return ids;
  }, [hoverStrand, layout, nodes]);
  function nodeOpacity(id: string) {
    if (hoverStrand !== null) return litIds.has(id) ? 1 : 0.25;
    if (
      !focusedIds.size ||
      focusedIds.has(id) ||
      pickedSet.has(id) ||
      (id === "work-in-progress" && wip?.parent === head)
    )
      return 1;
    return sideOpacity;
  }
  const refsBesideGraph =
    aids.refLinks && visible[visible.findIndex((column) => column.id === "graph") + 1]?.id === "refs";
  const graphWidth = Math.max(x(layout.lanes - 1) + 12, refsBesideGraph ? widthOf("graph") - 6 : 0);
  const start = Math.max(0, Math.min(Math.floor(viewport.top / rowHeight), nodes.length) - overscanRows);
  const end = Math.min(
    nodes.length,
    (viewport.height ? Math.ceil((viewport.top + viewport.height) / rowHeight) : initialRows) + overscanRows,
  );
  const inView = (from: number, to: number) => Math.max(from, to) >= start && Math.min(from, to) < end;
  // The graph cell spans every rendered row, so selected rows are painted here across its full width, padding included, to join the other cells.
  const highlightedRows = [
    ...pickedIds.filter((id) => positions.has(id)).map((id) => positions.get(id)!),
    ...(dirty && wipSelected ? [0] : []),
  ].filter((row) => inView(row, row));
  const graphHighlights = [
    ...[...new Set(highlightedRows)].map((row) => (
      <span key={row} className="graph-row-highlight" style={{ top: (row - start) * rowHeight, height: rowHeight }} />
    )),
    ...(hoverRow !== null && inView(hoverRow, hoverRow) && !highlightedRows.includes(hoverRow)
      ? [
          <span
            key="hover"
            className="graph-row-highlight graph-row-hover"
            style={{ top: (hoverRow - start) * rowHeight, height: rowHeight }}
          />,
        ]
      : []),
  ];
  function activateRow(index: number, event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }) {
    const id = nodes[index].id;
    if (id === "work-in-progress") onWorktree?.();
    else if (isWorktreeNode(id)) return;
    else if (stashIds.has(id)) onSelect(id);
    else selectCommit(id, event);
  }
  const graphSvg = (
    <GraphCanvas
      end={end}
      nodes={nodes}
      layout={layout}
      positions={positions}
      start={start}
      x={x}
      rowHeight={rowHeight}
      paint={paint}
      hoverStrand={hoverStrand}
      focusedIds={focusedIds}
      head={head}
      stashIds={stashIds}
      refsBesideGraph={refsBesideGraph}
      refsByTarget={refsByTarget}
      nodeRadius={nodeRadius}
      graphWidth={graphWidth}
      nodeOpacity={nodeOpacity}
      names={names}
      history={history}
      lead={lead}
      onCreateBranch={onCreateBranch}
      onCherryPick={onCherryPick}
      onRevert={onRevert}
      onRebase={onRebase}
      onExplain={onExplain}
      showCommitMenu={showCommitMenu}
      onStashAction={onStashAction}
      showStashMenu={showStashMenu}
      avatars={avatars}
      authorAvatars={authorAvatars}
      inView={inView}
    />
  );

  const graphScroll = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const measure = () => {
    const scroll = graphScroll.current;
    if (!scroll) return;
    const top = scroll.scrollTop,
      height = scroll.clientHeight,
      width = scroll.clientWidth;
    setViewport((current) =>
      current.top === top && current.height === height && current.width === width ? current : { top, height, width },
    );
  };
  useLayoutEffect(() => {
    const scroll = graphScroll.current;
    if (!scroll) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    return () => observer.disconnect();
  }, [nodes.length > 0]);
  // The refs column decides how many labels each row shows, so its width is watched like the viewport.
  const [refsWidth, setRefsWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const cell = headerRef.current?.querySelector<HTMLElement>('th[data-column="refs"]');
    if (!cell) {
      setRefsWidth(null);
      return;
    }
    const update = () => setRefsWidth(cell.offsetWidth - 6);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(cell);
    return () => observer.disconnect();
  }, [visible.map((column) => column.id).join(), nodes.length > 0]);
  function revealRow(index: number) {
    const scroll = graphScroll.current;
    if (!scroll || index < 0) return;
    const header = headerRef.current?.getBoundingClientRect().height ?? 0;
    const top = index * rowHeight;
    if (top < scroll.scrollTop) scroll.scrollTop = top;
    else if (top + rowHeight + header > scroll.scrollTop + scroll.clientHeight)
      scroll.scrollTop = top + rowHeight + header - scroll.clientHeight;
    measure();
  }
  useEffect(() => {
    const index = nodes.findIndex((node) => node.id === (selected ?? (wipSelected ? "work-in-progress" : null)));
    if (index >= 0 && (index < start + overscanRows || index >= end - overscanRows)) revealRow(index);
  }, [selected, wipSelected, nodes.length]);
  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const button = graphScroll.current?.querySelector<HTMLButtonElement>(
      `tr[data-node="${CSS.escape(pendingFocus.current)}"] .commit-select`,
    );
    if (button) {
      pendingFocus.current = null;
      button.focus({ preventScroll: true });
    }
  });
  const { offscreen } = useOffscreenStrands({
    viewport,
    rowHeight,
    nodes,
    layout,
    positions,
    strandTips,
    names,
    allRefs,
  });

  return (
    <>
      {(((onCherryPick || onExplain) && (!multiSelectLearned || pickedIds.length > 1)) || (tools && !nodes.length)) && (
        <div className="commit-graph-bar">
          {(onCherryPick || onExplain) && (!multiSelectLearned || pickedIds.length > 1) && (
            <p className="commit-selection-hint">
              {multiSelectLearned
                ? t("graph.selectedCount", { count: pickedIds.length })
                : t("graph.multiSelectHint", { modifier: modifierKey })}
              {!multiSelectLearned &&
                pickedIds.length > 1 &&
                ` · ${t("graph.selectedCount", { count: pickedIds.length })}`}
            </p>
          )}
          {!nodes.length && tools}
        </div>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {columnAnnouncement}
      </span>
      {menuError && (
        <div className="error" role="alert">
          <strong>{menuError.title}</strong>
          <p>{message(menuError.detail)}</p>
          <button
            type="button"
            className="icon-button error-dismiss"
            aria-label={t("common.dismissError")}
            title={t("common.dismissError")}
            onClick={() => setMenuError(null)}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
      )}
      {nodes.length ? (
        <div className="graph-frame">
          <div
            ref={graphScroll}
            className="graph-scroll"
            style={{ "--graph-row": `${rowHeight}px` } as CSSProperties}
            onScroll={(event) => {
              const element = event.currentTarget;
              measure();
              if (onLoadMore && element.scrollHeight - element.scrollTop - element.clientHeight < rowHeight * 20)
                onLoadMore();
            }}
            role="region"
            aria-label={t("graph.historyGraph")}
            tabIndex={0}
            onKeyDown={(event) => {
              if (ignoresShortcuts(event.target) || event.altKey || !nodes.length) return;
              const key = event.key.toLowerCase();
              const first = key === "home" || (event.metaKey && key === "arrowup");
              const last = key === "end" || (event.metaKey && key === "arrowdown");
              if (!["arrowup", "arrowdown", "j", "k"].includes(key) && !first && !last) return;
              if ((event.ctrlKey || event.metaKey) && !first && !last) return;
              event.preventDefault();
              event.stopPropagation();
              const index = nodes.findIndex((node) => node.id === (wipSelected ? "work-in-progress" : selected));
              let next = first
                ? 0
                : last
                  ? nodes.length - 1
                  : nextItemIndex(index, nodes.length, key === "arrowup" || key === "k");
              // Other worktrees' WIP rows are not selectable: the keys move past them.
              const step = first || (!last && (key === "arrowdown" || key === "j")) ? 1 : -1;
              while (isWorktreeNode(nodes[next].id) && next + step >= 0 && next + step < nodes.length) next += step;
              if (isWorktreeNode(nodes[next].id)) return;
              if (nodes[next].id === "work-in-progress") onWorktree?.();
              else onSelect(nodes[next].id);
              pendingFocus.current = nodes[next].id;
              revealRow(next);
            }}
          >
            {offscreen.length > 0 && (
              <div className="graph-offscreen" style={{ top: headerRef.current?.getBoundingClientRect().height ?? 30 }}>
                <div style={{ paddingLeft: 6 }}>
                  {offscreen.map((item) => (
                    <button
                      type="button"
                      key={item.strand}
                      data-merge-target={
                        onMerge &&
                        currentRef &&
                        (item.name === currentRef.name || nodes[item.tip]?.id === currentRef.target)
                          ? ""
                          : undefined
                      }
                      style={{ "--lane": paint(item.strand) } as CSSProperties}
                      title={t("graph.backToTip", { name: item.name })}
                      onClick={() => {
                        const scroll = graphScroll.current;
                        if (scroll) {
                          scroll.scrollTop = item.tip * rowHeight;
                          measure();
                        }
                      }}
                    >
                      <Icon name="arrow-up-from-line" size={11} /> {item.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <table
              className="commit-table quiet-merges"
              onMouseLeave={() => {
                setHoverStrand(null);
                setHoverRow(null);
              }}
              style={{
                width: `max(100%, ${shown.reduce((total, column) => total + widthOf(column.id), capWidth)}px)`,
              }}
            >
              <colgroup>
                {shown.map((column) => (
                  <col key={column.id} style={{ width: widthOf(column.id) }} />
                ))}
                {tools && <col style={{ width: capWidth }} />}
              </colgroup>
              <caption className="sr-only">{t("graph.description")}</caption>
              <GraphHeader
                headerRef={headerRef}
                showColumnMenu={showColumnMenu}
                shown={shown}
                columnDrag={columnDrag}
                dragging={dragging}
                setColumnDrag={setColumnDrag}
                moveColumn={moveColumn}
                visible={visible}
                fit={fit}
                columns={columns}
                resize={resize}
                setColumns={setColumns}
                refsByTarget={refsByTarget}
                refWidths={refWidths}
                tools={tools}
              />
              <tbody
                onMouseMove={(event) => {
                  const row = Math.floor((event.clientY - event.currentTarget.getBoundingClientRect().top) / rowHeight);
                  const hovered = row >= start && row < end ? row : null;
                  if (hovered !== hoverRow) setHoverRow(hovered);
                  if (aids.hover && hovered !== null && layout.rows[hovered].color !== hoverStrand)
                    setHoverStrand(layout.rows[hovered].color);
                }}
              >
                {start > 0 && (
                  <tr className="graph-spacer" aria-hidden="true">
                    <td colSpan={shown.length + (tools ? 1 : 0)} style={{ height: start * rowHeight }} />
                  </tr>
                )}
                {nodes.slice(start, end).map((node, offset) => {
                  const index = start + offset;
                  const linked = worktreeByNode.get(node.id);
                  const isWip = node.id === "work-in-progress" || !!linked;
                  const commit = isWip ? null : history.commits[index - lead];
                  const previous = index - lead > 0 ? history.commits[index - lead - 1] : null;
                  const period = timeSeparators && commit ? timePeriod(commit.timestamp * 1000, locale) : null;
                  const periodStart =
                    period && (!previous || timePeriod(previous.timestamp * 1000, locale).key !== period.key)
                      ? period
                      : null;
                  const periodLabel =
                    periodStart &&
                    (periodStart.label ??
                      t(
                        periodStart.unit === "today"
                          ? "graph.period.today"
                          : periodStart.unit === "yesterday"
                            ? "graph.period.yesterday"
                            : "graph.period.last7Days",
                      ));
                  return (
                    <tr
                      key={node.id}
                      data-node={node.id}
                      className={`${pickedSet.has(node.id) || (isWip && wipSelected) ? "selected-commit" : index === hoverRow ? "hovered-row" : ""} ${isWip ? "wip-row" : ""}${linked ? " worktree-wip-row" : ""}${periodStart ? (index === 0 ? " period-start period-first" : " period-start") : ""}${hoverStrand !== null && !litIds.has(node.id) ? " graph-dimmed" : ""}${matches && !isWip && !matches.has(node.id) ? " graph-filtered-out" : ""}`}
                      data-merge-target={onMerge && node.id === currentRef?.target ? "" : undefined}
                      onContextMenu={(event) => {
                        if (
                          stashIds.has(node.id) &&
                          onStashAction &&
                          !(event.target instanceof Element && event.target.closest(".graph-cell"))
                        ) {
                          event.preventDefault();
                          event.stopPropagation();
                          void showStashMenu(node.id, event.clientX, event.clientY);
                          return;
                        }
                        if (
                          isWip ||
                          stashIds.has(node.id) ||
                          (!onCreateBranch && !onCherryPick && !onRevert && !onRebase && !onExplain) ||
                          (event.target instanceof Element && event.target.closest(".graph-cell"))
                        )
                          return;
                        event.preventDefault();
                        event.stopPropagation();
                        void showCommitMenu(node.id, event.clientX, event.clientY);
                      }}
                      onClick={(event) => {
                        if (event.target instanceof Element && !event.target.closest("button, .graph-cell"))
                          activateRow(index, event);
                      }}
                    >
                      {shown.map((column, position) => {
                        const span = tools && position === shown.length - 1 ? 2 : undefined;
                        switch (column.id) {
                          case "graph":
                            return index === start ? (
                              <td
                                key="graph"
                                data-column="graph"
                                className="graph-cell"
                                colSpan={span}
                                rowSpan={end - start}
                                onClick={(event) => {
                                  // The graph cell spans every rendered row, so the clicked row comes from the pointer height.
                                  const row =
                                    start +
                                    Math.floor(
                                      (event.clientY - event.currentTarget.getBoundingClientRect().top) / rowHeight,
                                    );
                                  if (row >= start && row < end) activateRow(row, event);
                                }}
                              >
                                {graphHighlights}
                                {graphSvg}
                              </td>
                            ) : null;
                          case "refs":
                            return (
                              <td key="refs" colSpan={span} data-column="refs" className="commit-refs-column">
                                {linked ? (
                                  <div className="commit-refs">
                                    <span
                                      className="worktree-wip-label"
                                      style={{ "--lane": paint(layout.rows[index].color) } as CSSProperties}
                                      title={linked.path}
                                    >
                                      <Icon name="folder-git-2" size={12} />
                                      {folderName(linked.path)}
                                    </span>
                                  </div>
                                ) : isWip ? (
                                  <div className="commit-refs">
                                    <span className="wip-ref-chip">WIP</span>
                                  </div>
                                ) : (
                                  <RefList
                                    refs={refsByTarget.get(node.id) ?? []}
                                    widths={refWidths(node.id)}
                                    available={refsWidth}
                                    renderBadge={(reference) => (
                                      <RefBadge
                                        key={`${reference.kind}:${reference.name}`}
                                        reference={reference}
                                        onCheckout={
                                          onCheckoutRef &&
                                          (reference.kind === "local" ||
                                            (reference.kind === "remote" && !reference.name.endsWith("/HEAD")))
                                            ? () => onCheckoutRef(reference)
                                            : undefined
                                        }
                                        disabled={branchDisabled}
                                        drag={refDragHandlers(reference)}
                                        onMenu={
                                          onTagMenu && reference.kind === "tag"
                                            ? (x, y) => onTagMenu(reference.name, x, y)
                                            : reference.kind === "local" || reference.kind === "remote"
                                              ? (x, y) => void showRefMenu(reference, node.id, x, y)
                                              : undefined
                                        }
                                        lane={paint(layout.rows[index].color)}
                                        sync={reference.kind === "local" ? syncs.get(reference.name) : undefined}
                                      />
                                    )}
                                  />
                                )}
                              </td>
                            );
                          case "commit":
                            return (
                              <td key="commit" colSpan={span} data-column="commit">
                                {linked ? (
                                  <button
                                    className="commit-subject commit-select wip-select worktree-wip-select"
                                    disabled={!onOpenWorktree}
                                    title={t("graph.worktreeWipHint", { path: linked.path })}
                                    onClick={() => onOpenWorktree?.(linked.path)}
                                  >
                                    <span>
                                      {t("graph.worktreeWip", { branch: linked.branch ?? linked.head.slice(0, 7) })}
                                    </span>
                                    <span className="wip-badge">
                                      {linked.changes} {t("graph.changesLower")}
                                    </span>
                                  </button>
                                ) : isWip ? (
                                  <button
                                    className="commit-subject commit-select wip-select"
                                    onClick={onWorktree}
                                    aria-pressed={wipSelected}
                                  >
                                    <span className="wip-title">{t("common.workingDirectory")}</span>
                                    <span className="wip-counters">
                                      {wip!.conflicts > 0 && (
                                        <span className="wip-stat wip-stat-conflicts">
                                          {t("graph.wipConflicts", { count: wip!.conflicts })}
                                        </span>
                                      )}
                                      {wip!.staged > 0 && (
                                        <span className="wip-stat wip-stat-staged">
                                          {t("graph.wipStaged", { count: wip!.staged })}
                                        </span>
                                      )}
                                      {wip!.unstaged + wip!.untracked > 0 && (
                                        <span className="wip-stat wip-stat-unstaged">
                                          {t("graph.wipUnstaged", { count: wip!.unstaged + wip!.untracked })}
                                        </span>
                                      )}
                                      {wip!.conflicts === 0 &&
                                        wip!.staged === 0 &&
                                        wip!.unstaged + wip!.untracked === 0 && (
                                          <span className="wip-badge">
                                            {wip!.files} {t("graph.changesLower")}
                                          </span>
                                        )}
                                    </span>
                                    {((wip!.added ?? 0) > 0 || (wip!.removed ?? 0) > 0) && (
                                      <span
                                        className="wip-diffstat"
                                        title={t("graph.wipDiffStat", {
                                          added: wip!.added ?? 0,
                                          removed: wip!.removed ?? 0,
                                        })}
                                      >
                                        <b>+{wip!.added ?? 0}</b>
                                        <i>−{wip!.removed ?? 0}</i>
                                      </span>
                                    )}
                                  </button>
                                ) : (
                                  <button
                                    className="commit-subject commit-select"
                                    onClick={(event) =>
                                      stashIds.has(node.id) ? onSelect(node.id) : selectCommit(node.id, event)
                                    }
                                    aria-haspopup={
                                      (onCreateBranch || onCherryPick || onRevert || onRebase || onExplain) &&
                                      !stashIds.has(node.id)
                                        ? "menu"
                                        : undefined
                                    }
                                    onKeyDown={(event) => {
                                      if (
                                        stashIds.has(node.id) ||
                                        (!onCreateBranch && !onCherryPick && !onRevert && !onRebase && !onExplain) ||
                                        !(event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
                                      )
                                        return;
                                      event.preventDefault();
                                      event.stopPropagation();
                                      const bounds = event.currentTarget.getBoundingClientRect();
                                      void showCommitMenu(node.id, bounds.left, bounds.bottom);
                                    }}
                                    aria-pressed={pickedSet.has(node.id)}
                                    title={commit!.subject}
                                  >
                                    {periodLabel && !periodInDate && (
                                      <span className="period-label">{periodLabel}</span>
                                    )}
                                    <span
                                      className={`commit-message${autoMerge.test(commit!.subject) ? " auto-merge" : ""}`}
                                    >
                                      {commit!.subject || t("commit.noMessage")}
                                    </span>
                                    {node.parents.length > 1 && <span className="merge-label">Merge</span>}
                                  </button>
                                )}
                              </td>
                            );
                          case "author":
                            return (
                              <td key="author" colSpan={span} data-column="author" className="commit-author-column">
                                {fit.compactAuthor && commit ? (
                                  <svg
                                    className="commit-author-avatar"
                                    width="24"
                                    height="24"
                                    viewBox="-12 -12 24 24"
                                    role="img"
                                    aria-label={commit.author}
                                  >
                                    <title>{commit.author}</title>
                                    <GraphAvatar
                                      author={commit.author}
                                      url={authorAvatars[commit.authorEmail?.trim().toLowerCase() ?? ""]}
                                    />
                                  </svg>
                                ) : (
                                  <div className="commit-author" title={commit?.author}>
                                    {commit?.author ?? "—"}
                                  </div>
                                )}
                              </td>
                            );
                          case "sha":
                            return (
                              <td key="sha" colSpan={span} data-column="sha" className="commit-sha-column">
                                {commit ? (
                                  <CopyButton value={commit.id} label={t("commit.copySha")}>
                                    <code className="commit-sha">{commit.id.slice(0, 7)}</code>
                                  </CopyButton>
                                ) : (
                                  "—"
                                )}
                              </td>
                            );
                          case "date":
                            return (
                              <td key="date" colSpan={span} data-column="date" className="commit-date-column">
                                {periodLabel && <span className="period-label">{periodLabel}</span>}
                                <div
                                  className="commit-date"
                                  title={commit ? fullDateFormat.format(new Date(commit.timestamp * 1000)) : undefined}
                                >
                                  {commit
                                    ? formatRelativeTime(
                                        commit.timestamp * 1000,
                                        locale,
                                        Date.now(),
                                        fit.compactDate ? "narrow" : "long",
                                      )
                                    : t("time.now")}
                                </div>
                              </td>
                            );
                        }
                      })}
                    </tr>
                  );
                })}
                {end < nodes.length && (
                  <tr className="graph-spacer" aria-hidden="true">
                    <td colSpan={shown.length + (tools ? 1 : 0)} style={{ height: (nodes.length - end) * rowHeight }} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="history-empty">{t(history.refs.length ? "graph.emptyFiltered" : "graph.emptyRepository")}</div>
      )}
    </>
  );
});
