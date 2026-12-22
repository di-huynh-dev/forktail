import { useEffect, useRef, useState } from "react";
import {
  graphColumns,
  readGraphColumnOrder,
  readGraphColumns,
  reorderGraphColumns,
  type GraphColumnId,
} from "../utils/graph-columns";
import { useI18n } from "@/core/i18n/i18n";

export function useGraphColumns({ repositoryPath }: { repositoryPath: string }) {
  const { t } = useI18n();
  const [columns, setColumns] = useState(() => {
    try {
      return readGraphColumns(localStorage.getItem(`forktail.graphColumns:${repositoryPath}`));
    } catch {
      return readGraphColumns(null);
    }
  });
  const [columnOrder, setColumnOrder] = useState(() => {
    try {
      return readGraphColumnOrder(localStorage.getItem(`forktail.graphColumnOrder:${repositoryPath}`));
    } catch {
      return readGraphColumnOrder(null);
    }
  });
  const [columnDrag, setColumnDrag] = useState<{
    id: GraphColumnId;
    target: GraphColumnId | null;
    after: boolean;
  } | null>(null);
  const dragging = useRef<{
    id: GraphColumnId;
    pointer: number;
    x: number;
    active: boolean;
    target: GraphColumnId | null;
    after: boolean;
  } | null>(null);
  const [columnAnnouncement, setColumnAnnouncement] = useState("");
  const headerRef = useRef<HTMLTableSectionElement>(null);
  const resize = useRef<{ id: GraphColumnId; x: number; width: number } | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(`forktail.graphColumns:${repositoryPath}`, JSON.stringify(columns));
    } catch {
      /* Column controls also work without storage. */
    }
  }, [columns, repositoryPath]);
  useEffect(() => {
    try {
      localStorage.setItem(`forktail.graphColumnOrder:${repositoryPath}`, JSON.stringify(columnOrder));
    } catch {
      /* Reordering also works without storage. */
    }
  }, [columnOrder, repositoryPath]);
  const visible = columnOrder
    .map((id) => graphColumns.find((column) => column.id === id)!)
    .filter((column) => columns[column.id].visible);
  function moveColumn(source: GraphColumnId, target: GraphColumnId, after: boolean) {
    const next = reorderGraphColumns(columnOrder, source, target, after);
    setColumnOrder(next);
    setColumnAnnouncement(
      t("graph.column.moved", {
        name: t(graphColumns.find((column) => column.id === source)!.label),
        position: next.filter((id) => columns[id].visible).indexOf(source) + 1,
      }),
    );
    requestAnimationFrame(() =>
      headerRef.current?.querySelector<HTMLElement>(`th[data-column="${source}"]`)?.focus({ preventScroll: true }),
    );
  }
  return {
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
  };
}
