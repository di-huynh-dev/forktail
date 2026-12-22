import type { MouseEvent, ReactNode } from "react";
import { graphEdgePath, type GraphRow } from "@/core/git/graph";
import { autoMerge, sideOpacity } from "../utils/graph-rendering";
import { isWorktreeNode } from "@/core/git/worktrees";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import GraphAvatar from "./GraphAvatar";
import { useI18n } from "@/core/i18n/i18n";
import type { Commit, GitRef, History, StashAction } from "@/core/types/git.types";

export function GraphCanvas({
  end,
  nodes,
  layout,
  positions,
  start,
  x,
  rowHeight,
  paint,
  hoverStrand,
  focusedIds,
  head,
  stashIds,
  refsBesideGraph,
  refsByTarget,
  nodeRadius,
  graphWidth,
  nodeOpacity,
  names,
  history,
  lead,
  onCreateBranch,
  onCherryPick,
  onRevert,
  onRebase,
  onExplain,
  showCommitMenu,
  onStashAction,
  showStashMenu,
  avatars,
  authorAvatars,
  inView,
}: {
  end: number;
  nodes: (Commit | { id: string; parents: string[] })[];
  layout: { rows: GraphRow[]; lanes: number };
  positions: Map<string, number>;
  start: number;
  x: (lane: number) => number;
  rowHeight: number;
  paint: (strand: number) => string;
  hoverStrand: number | null;
  focusedIds: Set<string>;
  head: string | null;
  stashIds: Set<string>;
  refsBesideGraph: boolean;
  refsByTarget: Map<string, GitRef[]>;
  nodeRadius: 4 | 3.5;
  graphWidth: number;
  nodeOpacity: (id: string) => 1 | 0.25 | 0.8;
  names: Map<number, string>;
  history: History;
  lead: number;
  onCreateBranch: ((id: string) => void) | undefined;
  onCherryPick: ((commits: Commit[]) => void) | undefined;
  onRevert: ((commit: Commit) => void) | undefined;
  onRebase: ((onto: string, interactive: boolean) => void) | undefined;
  onExplain: ((ids: string[]) => void) | undefined;
  showCommitMenu: (id: string, left: number, top: number) => Promise<void> | undefined;
  onStashAction: ((id: string, action: StashAction) => void) | undefined;
  showStashMenu: (id: string, left: number, top: number) => Promise<void> | undefined;
  avatars: boolean;
  authorAvatars: Record<string, string>;
  inView: (from: number, to: number) => boolean;
}) {
  const { t } = useI18n();
  const edgeElements: ReactNode[] = [];
  for (let index = 0; index < end; index++) {
    const node = nodes[index];
    const row = layout.rows[index];
    const parents = row.parents;
    for (let parentIndex = 0; parentIndex < parents.length; parentIndex++) {
      const endRow = positions.get(node.parents[parentIndex]);
      if ((endRow ?? nodes.length) < start) continue;
      const parent = parents[parentIndex];
      const startX = x(row.lane);
      const endX = x(parent.lane);
      const startY = index * rowHeight + rowHeight / 2;
      const endY = endRow === undefined ? nodes.length * rowHeight : endRow * rowHeight + rowHeight / 2;
      const path = graphEdgePath({ x: startX, y: startY }, x(parent.via), { x: endX, y: endY }, rowHeight / 2);
      edgeElements.push(
        <path
          key={`${node.id}:${parentIndex}`}
          d={path}
          stroke={paint(parent.color)}
          strokeWidth="2"
          fill="none"
          opacity={
            hoverStrand !== null
              ? parent.color === hoverStrand
                ? 1
                : 0.2
              : !focusedIds.size ||
                  ((focusedIds.has(node.id) || (node.id === "work-in-progress" && node.parents[0] === head)) &&
                    parentIndex === 0)
                ? 1
                : sideOpacity
          }
          strokeDasharray={
            stashIds.has(node.id)
              ? "1 3"
              : node.id === "work-in-progress" || isWorktreeNode(node.id)
                ? "4 4"
                : undefined
          }
          strokeLinecap={stashIds.has(node.id) ? "round" : undefined}
        />,
      );
    }
  }
  const refLinkElements: ReactNode[] = [];
  if (refsBesideGraph) {
    for (let index = start; index < end; index++) {
      const node = nodes[index];
      if (!refsByTarget.get(node.id)?.some((reference) => reference.kind !== "tag")) continue;
      const cy = index * rowHeight + rowHeight / 2;
      refLinkElements.push(
        <line
          key={`link:${node.id}`}
          className="graph-ref-link"
          x1={x(layout.rows[index].lane) + (node.id === head ? 8 : nodeRadius + 2)}
          y1={cy}
          x2={graphWidth}
          y2={cy}
          stroke={paint(layout.rows[index].color)}
          strokeWidth="1.5"
          opacity={nodeOpacity(node.id)}
        />,
      );
    }
  }
  const nodeElements: ReactNode[] = [];
  for (let index = start; index < end; index++) {
    const node = nodes[index];
    const row = layout.rows[index];
    const isWip = node.id === "work-in-progress" || isWorktreeNode(node.id);
    // Hovering a node names its author and the branch its strand belongs to.
    const branch = names.get(row.color);
    const tooltip = [
      history.commits[index - lead]?.author,
      branch !== undefined ? `${t("graph.ref.branch")}: ${branch}` : undefined,
    ]
      .filter(Boolean)
      .join("\n");
    const onContextMenu = (event: MouseEvent<SVGElement>) => {
      event.stopPropagation();
      if (isWip || (!onCreateBranch && !onCherryPick && !onRevert && !onRebase && !onExplain)) return;
      event.preventDefault();
      void showCommitMenu(node.id, event.clientX, event.clientY);
    };
    if (stashIds.has(node.id)) {
      nodeElements.push(
        <g
          key={node.id}
          className="graph-stash-node"
          opacity={nodeOpacity(node.id)}
          transform={`translate(${x(row.lane)} ${index * rowHeight + rowHeight / 2})`}
          style={{ cursor: "pointer" }}
          onContextMenu={
            onStashAction
              ? (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void showStashMenu(node.id, event.clientX, event.clientY);
                }
              : undefined
          }
        >
          <title>Stash</title>
          <rect
            x="-11"
            y="-11"
            width="22"
            height="22"
            rx="1"
            fill="var(--bg)"
            stroke={paint(row.color)}
            strokeWidth="2"
            strokeDasharray="1 3"
            strokeLinecap="round"
          />
          <path
            d="M-7 0l3-4h8l3 4v5H-7Zm0 0h4l1 2h4l1-2h4"
            fill="none"
            stroke={paint(row.color)}
            strokeWidth="1.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>,
      );
    } else if (!isWip && node.parents.length > 1) {
      // Merges carry their own glyph so they stand out from ordinary commits (automatic merges a bit smaller).
      const auto = autoMerge.test(history.commits[index - lead]?.subject ?? "");
      const radius = (avatars ? 11 : 7) - (auto ? 1 : 0),
        glyph = Math.round(radius * 1.3);
      nodeElements.push(
        <g
          key={node.id}
          className="graph-merge-node"
          opacity={nodeOpacity(node.id)}
          transform={`translate(${x(row.lane)} ${index * rowHeight + rowHeight / 2})`}
          style={{ cursor: "pointer", color: paint(row.color) }}
          onContextMenu={onContextMenu}
        >
          <title>{`Merge\n${tooltip}`}</title>
          <circle r={radius} fill="currentColor" stroke="var(--bg)" strokeWidth="1.5" />
          <g transform={`translate(${-glyph / 2} ${-glyph / 2})`} style={{ color: "var(--bg)" }}>
            <Icon name="git-merge" size={glyph} />
          </g>
        </g>,
      );
    } else if (avatars && !isWip) {
      const commit = history.commits[index - lead];
      nodeElements.push(
        <g
          key={node.id}
          className="graph-avatar-node"
          opacity={nodeOpacity(node.id)}
          transform={`translate(${x(row.lane)} ${index * rowHeight + rowHeight / 2})`}
          style={{ cursor: "pointer", color: paint(row.color) }}
          onContextMenu={onContextMenu}
        >
          <title>{tooltip}</title>
          <GraphAvatar author={commit.author} url={authorAvatars[commit.authorEmail?.trim().toLowerCase() ?? ""]} />
        </g>,
      );
    } else {
      nodeElements.push(
        <circle
          key={node.id}
          opacity={nodeOpacity(node.id)}
          cx={x(row.lane)}
          cy={index * rowHeight + rowHeight / 2}
          r={isWip ? 6 : nodeRadius}
          stroke={paint(row.color)}
          strokeWidth={isWip ? 1.5 : 2}
          fill={isWip ? "var(--bg)" : paint(row.color)}
          strokeDasharray={isWip ? "3 2" : undefined}
          style={{ cursor: "pointer" }}
          onContextMenu={onContextMenu}
        >
          {!isWip && <title>{tooltip}</title>}
        </circle>,
      );
    }
  }
  const headRow = head ? positions.get(head) : undefined;
  return (
    <svg
      aria-hidden="true"
      width={graphWidth}
      height={(end - start) * rowHeight}
      viewBox={`0 ${start * rowHeight} ${graphWidth} ${(end - start) * rowHeight}`}
    >
      {edgeElements}
      {head && headRow !== undefined && inView(headRow, headRow) && (
        <circle
          className="graph-head-ring"
          cx={x(layout.rows[headRow].lane)}
          cy={headRow * rowHeight + rowHeight / 2}
          r={avatars ? Math.min(9, rowHeight / 2 - 4) : 6.5}
          fill="none"
          stroke={paint(layout.rows[headRow].color)}
          strokeWidth="1.5"
          opacity={nodeOpacity(head)}
        >
          <title>{t("graph.youAreHere")}</title>
        </circle>
      )}
      {refLinkElements}
      {nodeElements}
    </svg>
  );
}
