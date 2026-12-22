import { useMemo } from "react";
import type { Commit, GitRef } from "@/core/types/git.types";
import type { GraphRow } from "@/core/git/graph";

export function useOffscreenStrands({
  viewport,
  rowHeight,
  nodes,
  layout,
  positions,
  strandTips,
  names,
  allRefs,
}: {
  viewport: { top: number; height: number; width: number };
  rowHeight: number;
  nodes: (Commit | { id: string; parents: string[] })[];
  layout: { rows: GraphRow[]; lanes: number };
  positions: Map<string, number>;
  strandTips: Map<number, number>;
  names: Map<number, string>;
  allRefs: Map<string, GitRef[]>;
}) {
  // Branches whose tip scrolled above the viewport keep their name in a band under the header.
  const firstVisible = Math.floor(viewport.top / rowHeight);
  const offscreen = useMemo(() => {
    const items: { strand: number; name: string; tip: number; lane: number }[] = [];
    if (firstVisible <= 0) return items;
    const seen = new Set<number>();
    const limit = Math.min(firstVisible, nodes.length);
    for (let index = 0; index < limit; index++) {
      const parents = layout.rows[index].parents;
      for (let parentIndex = 0; parentIndex < parents.length; parentIndex++) {
        const parent = parents[parentIndex];
        const target = positions.get(nodes[index].parents[parentIndex]) ?? nodes.length;
        if (target < firstVisible || seen.has(parent.color)) continue;
        seen.add(parent.color);
        // A line with no branch at its tip still gets a handle: its tag, or the tip's short SHA.
        const tip = strandTips.get(parent.color) ?? -1;
        const name =
          names.get(parent.color) ??
          (tip < 0
            ? undefined
            : (allRefs.get(nodes[tip].id)?.find((reference) => reference.kind === "tag")?.name ??
              (nodes[tip].id === "work-in-progress" ? undefined : nodes[tip].id.slice(0, 7))));
        if (name !== undefined) items.push({ strand: parent.color, name, tip, lane: parent.via });
      }
    }
    items.sort((a, b) => a.lane - b.lane);
    return items;
  }, [firstVisible, nodes, layout, positions, strandTips, names, allRefs]);
  return { offscreen };
}
