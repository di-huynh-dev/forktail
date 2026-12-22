import { moveRailItem, setRailOrder, type RailItem, useRailOrder } from "@/app/utils/rail-order";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
  useState,
} from "react";

export function useRailDrag() {
  const railOrder = useRailOrder();
  const railDrag = useRef<{
    item: RailItem;
    pointer: number;
    y: number;
    active: boolean;
    target: RailItem | null;
    after: boolean;
  } | null>(null);
  const railDragged = useRef(false);
  const [railDrop, setRailDrop] = useState<{ item: RailItem; target: RailItem | null; after: boolean } | null>(null);
  // Activity bar entries are reordered by dragging them along the rail, or with Alt+↑ / ↓ from the keyboard.
  function railProps(item: RailItem) {
    return {
      "data-rail-item": item,
      "data-rail-drop":
        railDrop?.item === item
          ? "source"
          : railDrop?.target === item && railDrop.target !== railDrop.item
            ? railDrop.after
              ? "after"
              : "before"
            : undefined,
      "aria-keyshortcuts": "Alt+ArrowUp Alt+ArrowDown",
    };
  }
  function railItemAt(target: EventTarget | null) {
    return target instanceof Element ? target.closest<HTMLElement>("[data-rail-item]") : null;
  }
  function startRailDrag(event: ReactPointerEvent<HTMLElement>) {
    const element = railItemAt(event.target);
    if (event.button !== 0 || !element) return;
    railDragged.current = false;
    railDrag.current = {
      item: element.dataset.railItem as RailItem,
      pointer: event.pointerId,
      y: event.clientY,
      active: false,
      target: null,
      after: false,
    };
  }
  function moveRailDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = railDrag.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!drag.active) {
      if (Math.abs(event.clientY - drag.y) < 6) return;
      drag.active = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-rail-item]"));
    const target =
      entries.find((entry) => event.clientY < entry.getBoundingClientRect().bottom + 9) ?? entries[entries.length - 1];
    const bounds = target?.getBoundingClientRect();
    drag.target = (target?.dataset.railItem as RailItem | undefined) ?? null;
    drag.after = !!bounds && event.clientY > bounds.top + bounds.height / 2;
    setRailDrop({ item: drag.item, target: drag.target, after: drag.after });
  }
  function endRailDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = railDrag.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    railDrag.current = null;
    setRailDrop(null);
    if (!drag.active) return;
    railDragged.current = true;
    requestAnimationFrame(() => {
      railDragged.current = false;
    });
    if (drag.target && drag.target !== drag.item)
      setRailOrder(moveRailItem(railOrder, drag.item, drag.target, drag.after));
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function cancelRailDrag() {
    railDrag.current = null;
    setRailDrop(null);
  }
  function railKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    const element = railItemAt(event.target);
    if (event.key === "Escape" && railDrag.current?.active) {
      event.preventDefault();
      event.stopPropagation();
      const pointer = railDrag.current.pointer;
      cancelRailDrag();
      if (event.currentTarget.hasPointerCapture(pointer)) event.currentTarget.releasePointerCapture(pointer);
      return;
    }
    if (
      !element ||
      !event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !["ArrowUp", "ArrowDown"].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const item = element.dataset.railItem as RailItem,
      rail = event.currentTarget;
    const shown = Array.from(rail.querySelectorAll<HTMLElement>("[data-rail-item]")).map(
      (entry) => entry.dataset.railItem as RailItem,
    );
    const next = shown[shown.indexOf(item) + (event.key === "ArrowUp" ? -1 : 1)];
    if (next) setRailOrder(moveRailItem(railOrder, item, next, event.key === "ArrowDown"));
    requestAnimationFrame(() => rail.querySelector<HTMLElement>(`[data-rail-item="${item}"]`)?.focus());
  }
  return { railOrder, railDragged, railProps, startRailDrag, moveRailDrag, endRailDrag, cancelRailDrag, railKeyDown };
}
