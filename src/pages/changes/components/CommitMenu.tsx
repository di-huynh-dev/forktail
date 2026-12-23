import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

const MENU_WIDTH = 268;
const MENU_GAP = 6;
const MENU_MARGIN = 8;

export function commitMenuPosition(
  anchor: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
  viewport: { width: number; height: number },
  container?: Pick<DOMRect, "left" | "right"> | null,
): { left: number; top?: number; bottom?: number } {
  const width = Math.min(MENU_WIDTH, viewport.width - MENU_MARGIN * 2);
  const maxRight = Math.min(container ? container.right : viewport.width, viewport.width - MENU_MARGIN);
  const minLeft = Math.max(MENU_MARGIN, container ? container.left : MENU_MARGIN);
  let left: number;
  if (anchor.left + width <= maxRight) left = anchor.left;
  else if (anchor.right - width >= minLeft) left = anchor.right - width;
  else left = anchor.left;
  left = Math.max(MENU_MARGIN, Math.min(left, viewport.width - width - MENU_MARGIN));
  const spaceAbove = anchor.top - MENU_GAP - MENU_MARGIN;
  const spaceBelow = viewport.height - anchor.bottom - MENU_GAP - MENU_MARGIN;
  return spaceAbove >= 160 || spaceAbove >= spaceBelow
    ? { left, bottom: viewport.height - anchor.top + MENU_GAP }
    : { left, top: anchor.bottom + MENU_GAP };
}

function moveBetweenItems(event: KeyboardEvent<HTMLDivElement>) {
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled")];
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = {
    ArrowDown: (index + 1) % items.length,
    ArrowUp: (Math.max(index, 0) - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  items[next]?.focus();
}

export function CommitMenu({
  anchor,
  trigger,
  label,
  onClose,
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  trigger: RefObject<HTMLButtonElement | null>;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const popover = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<ReturnType<typeof commitMenuPosition> | null>(null);
  useLayoutEffect(() => {
    const bounds = anchor.current?.getBoundingClientRect();
    if (bounds)
      setPosition(
        commitMenuPosition(
          bounds,
          { width: window.innerWidth, height: window.innerHeight },
          anchor.current?.closest("form")?.getBoundingClientRect(),
        ),
      );
  }, [anchor]);
  useEffect(() => {
    if (position) popover.current?.focus({ preventScroll: true });
  }, [position]);
  useEffect(() => {
    const closeOutside = ({ target }: Event) => {
      if (target instanceof Node && (anchor.current?.contains(target) || popover.current?.contains(target))) return;
      onClose();
    };
    document.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("scroll", closeOutside, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("scroll", closeOutside, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [anchor, onClose]);
  if (!position) return null;
  return createPortal(
    <div
      ref={popover}
      className="commit-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={position}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
          trigger.current?.focus();
        } else moveBetweenItems(event);
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
