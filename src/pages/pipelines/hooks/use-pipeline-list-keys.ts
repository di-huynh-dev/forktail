import { useEffect, type RefObject } from "react";

export function usePipelineListKeys({
  active,
  listActive,
  blocked,
  rows,
  visibleItems,
  selected,
  writeBusy,
  onSelect,
  onEscape,
}: {
  active: boolean;
  listActive: boolean;
  blocked: boolean;
  rows: RefObject<HTMLDivElement | null>;
  visibleItems: { id: number }[];
  selected: number | null;
  writeBusy: boolean;
  onSelect: (id: number) => void;
  onEscape: () => void;
}) {
  useEffect(() => {
    if (!active) return;
    const keys = (event: KeyboardEvent) => {
      // Arrow keys move the pipeline selection instead of scrolling the list. WebKit does not focus a
      // clicked button, so they are taken while nothing else has focus as well as from the list itself.
      const focus = document.activeElement;
      if (
        listActive &&
        ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key) &&
        !event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        !event.defaultPrevented &&
        (!focus || focus === document.body || rows.current?.contains(focus)) &&
        !document.querySelector("dialog[open]")
      ) {
        if (!visibleItems.length) return;
        event.preventDefault();
        if (writeBusy) return;
        const index = visibleItems.findIndex((item) => item.id === selected);
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? visibleItems.length - 1
              : Math.max(0, Math.min(visibleItems.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
        if (next !== index) onSelect(visibleItems[next].id);
        rows.current?.querySelectorAll<HTMLButtonElement>(".pipeline-row")[next]?.scrollIntoView({ block: "nearest" });
        return;
      }
      if (event.key !== "Escape" || event.defaultPrevented || blocked || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      onEscape();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [active, listActive, blocked, visibleItems, selected, writeBusy, onSelect, onEscape]);
}
