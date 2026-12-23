import { columnWidth, type FittedColumns, type GraphColumnId, type GraphColumns } from "../utils/graph-columns";
import { refsFitWidth } from "../utils/ref-labels";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import type { GitRef } from "@/core/types/git.types";

export function GraphHeader({
  headerRef,
  showColumnMenu,
  shown,
  columnDrag,
  dragging,
  setColumnDrag,
  moveColumn,
  visible,
  fit,
  columns,
  resize,
  setColumns,
  refsByTarget,
  refWidths,
  tools,
}: {
  headerRef: RefObject<HTMLTableSectionElement | null>;
  showColumnMenu: (left: number, top: number) => Promise<void>;
  shown: (
    | { readonly id: "graph"; readonly label: "graph.column.graph"; readonly width: 112; readonly min: 48 }
    | { readonly id: "refs"; readonly label: "graph.column.branchTagLabel"; readonly width: 200; readonly min: 120 }
    | { readonly id: "commit"; readonly label: "common.commit"; readonly width: 360; readonly min: 180 }
    | { readonly id: "author"; readonly label: "graph.column.authorLabel"; readonly width: 130; readonly min: 70 }
    | { readonly id: "sha"; readonly label: "SHA"; readonly width: 90; readonly min: 65 }
    | { readonly id: "date"; readonly label: "graph.column.when"; readonly width: 100; readonly min: 70 }
  )[];
  columnDrag: { id: GraphColumnId; target: GraphColumnId | null; after: boolean } | null;
  dragging: RefObject<{
    id: GraphColumnId;
    pointer: number;
    x: number;
    active: boolean;
    target: GraphColumnId | null;
    after: boolean;
  } | null>;
  setColumnDrag: Dispatch<SetStateAction<{ id: GraphColumnId; target: GraphColumnId | null; after: boolean } | null>>;
  moveColumn: (source: GraphColumnId, target: GraphColumnId, after: boolean) => void;
  visible: (
    | { readonly id: "graph"; readonly label: "graph.column.graph"; readonly width: 112; readonly min: 48 }
    | { readonly id: "refs"; readonly label: "graph.column.branchTagLabel"; readonly width: 200; readonly min: 120 }
    | { readonly id: "commit"; readonly label: "common.commit"; readonly width: 360; readonly min: 180 }
    | { readonly id: "author"; readonly label: "graph.column.authorLabel"; readonly width: 130; readonly min: 70 }
    | { readonly id: "sha"; readonly label: "SHA"; readonly width: 90; readonly min: 65 }
    | { readonly id: "date"; readonly label: "graph.column.when"; readonly width: 100; readonly min: 70 }
  )[];
  fit: FittedColumns;
  columns: GraphColumns;
  resize: RefObject<{ id: GraphColumnId; x: number; width: number } | null>;
  setColumns: Dispatch<SetStateAction<GraphColumns>>;
  refsByTarget: Map<string, GitRef[]>;
  refWidths: (target: string) => number[];
  tools: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <thead
      ref={headerRef}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void showColumnMenu(event.clientX, event.clientY);
      }}
    >
      <tr>
        {shown.map((column, position) => (
          <th
            key={column.id}
            scope="col"
            data-column={column.id}
            tabIndex={0}
            aria-haspopup="menu"
            aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
            title={`${t("graph.column.reorderHint")} · ${t("graph.column.headerHint")}`}
            className={
              columnDrag?.id === column.id
                ? "column-dragging"
                : columnDrag?.target === column.id
                  ? columnDrag.after
                    ? "column-drop-after"
                    : "column-drop-before"
                  : undefined
            }
            onPointerDown={(event) => {
              if (
                event.button !== 0 ||
                (event.target instanceof Element && event.target.closest(".graph-column-resizer"))
              )
                return;
              event.currentTarget.focus({ preventScroll: true });
              dragging.current = {
                id: column.id,
                pointer: event.pointerId,
                x: event.clientX,
                active: false,
                target: null,
                after: false,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = dragging.current;
              if (!drag) return;
              if (!drag.active && Math.abs(event.clientX - drag.x) < 6) return;
              drag.active = true;
              const scroll = event.currentTarget.closest<HTMLElement>(".graph-scroll")!;
              const viewport = scroll.getBoundingClientRect();
              if (event.clientX < viewport.left + 28) scroll.scrollLeft -= 16;
              else if (event.clientX > viewport.right - 28) scroll.scrollLeft += 16;
              const headers = Array.from(headerRef.current!.querySelectorAll<HTMLTableCellElement>("th[data-column]"));
              const target = headers.find((cell) => {
                const bounds = cell.getBoundingClientRect();
                return (
                  event.clientX >= bounds.left &&
                  event.clientX < bounds.right &&
                  event.clientY >= bounds.top - 24 &&
                  event.clientY <= bounds.bottom + 24
                );
              });
              drag.target = (target?.dataset.column as GraphColumnId | undefined) ?? null;
              const bounds = target?.getBoundingClientRect();
              drag.after = !!bounds && event.clientX > bounds.left + bounds.width / 2;
              setColumnDrag({ id: drag.id, target: drag.target, after: drag.after });
            }}
            onPointerUp={(event) => {
              const drag = dragging.current;
              if (drag?.active && drag.target && drag.target !== drag.id) moveColumn(drag.id, drag.target, drag.after);
              dragging.current = null;
              setColumnDrag(null);
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onPointerCancel={() => {
              dragging.current = null;
              setColumnDrag(null);
            }}
            onLostPointerCapture={() => {
              dragging.current = null;
              setColumnDrag(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && dragging.current) {
                event.preventDefault();
                event.stopPropagation();
                const pointer = dragging.current.pointer;
                dragging.current = null;
                setColumnDrag(null);
                if (event.currentTarget.hasPointerCapture(pointer)) event.currentTarget.releasePointerCapture(pointer);
                return;
              }
              if (
                event.altKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey &&
                ["ArrowLeft", "ArrowRight"].includes(event.key) &&
                event.target === event.currentTarget
              ) {
                event.preventDefault();
                event.stopPropagation();
                const next =
                  visible[visible.findIndex((item) => item.id === column.id) + (event.key === "ArrowLeft" ? -1 : 1)];
                if (next) moveColumn(column.id, next.id, event.key === "ArrowRight");
                return;
              }
              if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                event.preventDefault();
                event.stopPropagation();
                const bounds = event.currentTarget.getBoundingClientRect();
                void showColumnMenu(bounds.left, bounds.bottom);
              }
            }}
          >
            {fit.compactAuthor && column.id === "author" ? (
              <span className="sr-only">{t(column.label)}</span>
            ) : (
              t(column.label)
            )}
            <span
              className="graph-column-resizer"
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label={t("graph.column.resize", { name: t(column.label) })}
              aria-valuemin={column.min}
              aria-valuemax={1600}
              aria-valuenow={Math.round(columns[column.id].width)}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                resize.current = {
                  id: column.id,
                  x: event.clientX,
                  width:
                    event.currentTarget.parentElement!.getBoundingClientRect().width +
                    (position === shown.length - 1 ? fit.lent : 0),
                };
                event.currentTarget.setPointerCapture(event.pointerId);
                event.currentTarget.focus();
              }}
              onPointerMove={(event) => {
                const drag = resize.current;
                if (!drag) return;
                const width = columnWidth(drag.id, drag.width + event.clientX - drag.x);
                setColumns((current) => ({ ...current, [drag.id]: { ...current[drag.id], width } }));
              }}
              onPointerUp={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId))
                  event.currentTarget.releasePointerCapture(event.pointerId);
              }}
              onLostPointerCapture={() => {
                resize.current = null;
              }}
              onKeyDown={(event) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                event.stopPropagation();
                const width =
                  event.key === "Home"
                    ? column.min
                    : event.key === "End"
                      ? 1600
                      : columnWidth(column.id, columns[column.id].width + (event.key === "ArrowLeft" ? -10 : 10));
                setColumns((current) => ({ ...current, [column.id]: { ...current[column.id], width } }));
              }}
              title={column.id === "refs" ? t("graph.column.fitHint") : undefined}
              onDoubleClick={() =>
                setColumns((current) => ({
                  ...current,
                  [column.id]: {
                    ...current[column.id],
                    width:
                      column.id === "refs"
                        ? columnWidth("refs", Math.min(640, refsFitWidth([...refsByTarget.keys()].map(refWidths))))
                        : column.width,
                  },
                }))
              }
            />
          </th>
        ))}
        {/* A header-only end column: it closes the row of headings and keeps the tools in a fixed slot; sticky within the table, so it never widens the scroll area. */}
        {tools && (
          <th className="graph-header-cap" scope="col" aria-label={t("graph.options")}>
            <div>
              {tools}
              <button
                type="button"
                className="icon-button graph-column-menu"
                aria-haspopup="menu"
                aria-label={t("graph.options")}
                title={t("graph.options")}
                onClick={(event) => {
                  const bounds = event.currentTarget.getBoundingClientRect();
                  void showColumnMenu(bounds.left, bounds.bottom);
                }}
              >
                <Icon name="settings" size={14} />
              </button>
            </div>
          </th>
        )}
      </tr>
    </thead>
  );
}
