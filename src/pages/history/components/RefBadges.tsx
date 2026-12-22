import { useI18n } from "@/core/i18n/i18n";
import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { fittingRefs, splitRefName, syncText, type RefSync } from "../utils/ref-labels";
import { onLaneVar } from "@/core/theme/themes";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { GitRef } from "@/core/types/git.types";

export const refIcons: Record<string, string> = {
  tag: "tag",
  stash: "archive",
  remote: "cloud",
  local: "laptop",
  head: "git-commit-horizontal",
};

export function RefBadge({
  reference,
  lane,
  sync,
  drag,
  onCheckout,
  onMenu,
  disabled = false,
}: {
  reference: GitRef;
  lane?: string;
  sync?: RefSync;
  drag?: HTMLAttributes<HTMLSpanElement>;
  onCheckout?: () => void;
  onMenu?: (x: number, y: number) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const label =
    reference.kind === "tag"
      ? "Tag"
      : reference.kind === "stash"
        ? "Stash"
        : reference.kind === "remote"
          ? t("graph.ref.remote")
          : reference.kind === "head"
            ? "HEAD"
            : t("graph.ref.local");
  const syncLabel = !sync
    ? ""
    : sync.state === "synced"
      ? t("graph.ref.inSyncWith", { remote: sync.remote })
      : sync.state === "unpublished"
        ? t("graph.ref.unpublished")
        : [
            sync.ahead ? t("graph.ref.aheadOf", { count: sync.ahead, remote: sync.remote }) : "",
            sync.behind ? t("graph.ref.behind", { count: sync.behind, remote: sync.remote }) : "",
          ]
            .filter(Boolean)
            .join(" · ");
  const unavailable = disabled || reference.current;
  const checkout = () => {
    if (!unavailable) onCheckout?.();
  };
  return (
    <span
      {...drag}
      role={onCheckout ? "button" : undefined}
      tabIndex={onCheckout && !unavailable ? 0 : undefined}
      aria-disabled={onCheckout ? unavailable : undefined}
      onClick={
        onCheckout
          ? (event) => {
              if (event.detail !== 2) return;
              event.preventDefault();
              event.stopPropagation();
              checkout();
            }
          : undefined
      }
      onKeyDown={
        onCheckout
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                checkout();
              }
            }
          : undefined
      }
      onContextMenu={
        onMenu
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
              onMenu(event.clientX, event.clientY);
            }
          : undefined
      }
      className={`ref-badge${onCheckout ? " ref-checkout" : ""} ref-${reference.kind} ${reference.current ? "ref-current" : ""}${drag ? " ref-draggable" : ""}`}
      style={lane ? ({ "--lane": lane, "--on-lane": onLaneVar(lane) } as CSSProperties) : undefined}
      title={`${label}: ${reference.name}${reference.current ? t("graph.ref.currentSuffix") : ""}${drag ? t("graph.ref.dragToMergeSuffix") : ""}${onCheckout && !reference.current ? t(disabled ? "graph.ref.checkoutUnavailableSuffix" : "graph.ref.doubleClickSuffix") : ""}${syncLabel ? `\n${syncLabel}` : ""}`}
    >
      <Icon
        name={reference.current && reference.kind === "local" ? "check" : (refIcons[reference.kind] ?? "git-branch")}
        size={11}
      />
      <span className="sr-only">{label}: </span>
      <RefName name={reference.name} />
      {reference.current && reference.kind === "local" && (
        <span className="ref-current-label">{t("branch.currentLower")}</span>
      )}
      {sync && (
        <span className={`ref-sync ref-sync-${sync.state}`}>
          {sync.state === "synced" ? (
            <Icon name="cloud-check" size={12} />
          ) : sync.state === "unpublished" ? (
            <Icon name="cloud-off" size={11} />
          ) : (
            syncText(sync)
          )}
          <span className="sr-only">{syncLabel}</span>
        </span>
      )}
    </span>
  );
}

export function RefName({ name }: { name: string }) {
  const [head, tail] = splitRefName(name);
  return (
    <span className="ref-name">
      <span className="ref-name-head">{head}</span>
      {tail && <span className="ref-name-tail">{tail}</span>}
    </span>
  );
}

// One row of the Branch / Tag column: labels that fit, then a "+N" chip opening the full list.
export function RefList({
  refs,
  widths,
  available,
  renderBadge,
}: {
  refs: GitRef[];
  widths: number[];
  available: number | null;
  renderBadge: (reference: GitRef) => ReactNode;
}) {
  const { t } = useI18n();
  const [menu, setMenu] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const count = available === null ? refs.length : fittingRefs(widths, available);
  const hidden = refs.slice(count);
  useEffect(() => {
    if (!menu) return;
    popover.current?.focus({ preventScroll: true });
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (popover.current?.contains(target) || chip.current?.contains(target));
    const close = (event: Event) => {
      if (!inside(event.target)) setMenu(null);
    };
    const dismiss = () => setMenu(null);
    document.addEventListener("pointerdown", close, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, [menu]);
  const open = () => {
    const bounds = chip.current!.getBoundingClientRect();
    const left = Math.max(8, Math.min(bounds.left, window.innerWidth - 428));
    setMenu(
      bounds.bottom + 120 < window.innerHeight
        ? { left, top: bounds.bottom + 4 }
        : { left, bottom: window.innerHeight - bounds.top + 4 },
    );
  };
  const stop = (event: { stopPropagation(): void }) => event.stopPropagation();
  return (
    <div className="commit-refs" title={refs.map((reference) => reference.name).join(" · ")}>
      {refs.slice(0, count).map(renderBadge)}
      {hidden.length > 0 && (
        <button
          ref={chip}
          type="button"
          className="ref-more"
          aria-haspopup="dialog"
          aria-expanded={menu !== null}
          aria-label={t("graph.ref.moreRefs", { count: hidden.length })}
          title={hidden.map((reference) => reference.name).join("\n")}
          onClick={(event) => {
            event.stopPropagation();
            if (menu) setMenu(null);
            else open();
          }}
        >
          +{hidden.length}
        </button>
      )}
      {menu &&
        hidden.length > 0 &&
        createPortal(
          <div
            ref={popover}
            className="ref-overflow"
            role="dialog"
            aria-label={t("graph.ref.refsOnCommit")}
            tabIndex={-1}
            style={menu}
            onClick={stop}
            onDoubleClick={stop}
            onContextMenu={stop}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Escape") {
                event.preventDefault();
                setMenu(null);
                chip.current?.focus();
              }
            }}
          >
            <p>{t("graph.ref.refsOnCommit")}</p>
            {refs.map(renderBadge)}
          </div>,
          document.body,
        )}
    </div>
  );
}
