import Skeleton from "@/core/components/feedback/Skeleton";
import { useI18n } from "@/core/i18n/i18n";
import { GraphVisibilityButton, Icon } from "@/core/components/icon/WorkspaceControls";
import { nextItemIndex } from "@/core/utils/keyboard";
import { LayoutDetails } from "@/core/preferences/LayoutPreferences";
import { modifierKey } from "@/core/components/command-palette/CommandPalette";
import { snoozeDays, stashAge } from "@/core/git/stale-stashes";
import { branchAge } from "../utils/branch-age";
import type { Stash } from "../types/branches.types";
import type { StashAction } from "@/core/types/git.types";

// Modifier clicks pick stashes for a bulk delete: Cmd/Ctrl toggles one, Shift extends the range from the last pick.
export type StashPick = { id: string; toggle: boolean; range: boolean };

export function StashList({
  stashes,
  busy,
  loading,
  error,
  onAction,
  onRefresh,
  showStashes = true,
  onToggleStashes,
  selected = null,
  onReveal,
  picked = [],
  onPick,
  onDeletePicked,
  onClearPicked,
  reminder,
  now = Date.now(),
}: {
  showStashes?: boolean;
  onToggleStashes?: () => void;
  selected?: string | null;
  onReveal?: (stash: Stash) => void;
  picked?: string[];
  onPick?: (pick: StashPick) => void;
  onDeletePicked?: (stash?: Stash) => void;
  onClearPicked?: () => void;
  reminder?: {
    stale: (Stash & { createdAt: number })[];
    days: number;
    reviewing: boolean;
    onReview: (reviewing: boolean) => void;
    onSnooze: () => void;
    onIgnore: (stash: Stash) => void;
  };
  now?: number;
  stashes: Stash[];
  busy: boolean;
  loading: boolean;
  error: string;
  onAction: (stash: Stash, action: StashAction) => void;
  onRefresh: () => void;
}) {
  const { t, message, locale } = useI18n();
  const stale = reminder?.stale ?? [];
  const reviewing = !!reminder?.reviewing && stale.length > 0;
  const notice = stale.length
    ? t("stash.oldNotice", { count: stale.length, limit: reminder!.days, days: stashAge(stale[0].createdAt, now) })
    : "";
  const age = (stash: Stash) => branchAge(stash.createdAt, locale, now);
  return (
    <LayoutDetails
      section="refs:stashes"
      defaultOpen={false}
      className={`reference-section stash-section${showStashes ? "" : " graph-refs-hidden"}`}
      onKeyDown={(event) => {
        const entry = event.target instanceof Element ? event.target.closest<HTMLDetailsElement>(".stash-entry") : null;
        if (!entry) return;
        // Delete on a stash row removes it, or every picked stash when it is one of them.
        if (
          (event.key === "Delete" || event.key === "Backspace") &&
          event.target instanceof HTMLElement &&
          event.target.matches("summary") &&
          onDeletePicked &&
          !busy &&
          !loading
        ) {
          event.preventDefault();
          event.stopPropagation();
          onDeletePicked(stashes.find((stash) => `stash:${stash.id}` === entry.dataset.layoutSection));
          return;
        }
        if (!["Escape", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape" && picked.length && !entry.open) {
          onClearPicked?.();
          return;
        }
        if (event.key === "Escape") {
          entry.open = false;
          entry.querySelector<HTMLElement>("summary")?.focus();
          return;
        }
        entry.open = true;
        const buttons = Array.from(entry.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        const index = buttons.findIndex((button) => button === document.activeElement);
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? buttons.length - 1
              : nextItemIndex(index, buttons.length, event.key === "ArrowUp");
        buttons[next]?.focus();
      }}
    >
      <summary>
        <Icon name="chevron-down" size={12} />
        {t("sidebar.stashesHeading")} <span>{stashes.length}</span>
        {stale.length > 0 && (
          <span className="stash-old" title={notice}>
            {t("stash.oldCount", { count: stale.length })}
          </span>
        )}
        {onToggleStashes && (
          <GraphVisibilityButton
            visible={showStashes}
            label={showStashes ? t("sidebar.hideAllStashes") : t("graph.showAllStashes")}
            onToggle={onToggleStashes}
          />
        )}
      </summary>
      {loading && <Skeleton rows={2} label={t("stash.loading")} />}
      {error ? (
        <div className="stash-list-error" role="alert">
          <p>{message(error)}</p>
          <button disabled={busy || loading} onClick={onRefresh}>
            {t("common.retry")}
          </button>
        </div>
      ) : (
        !loading && !stashes.length && <p className="sidebar-empty">{t("stash.empty")}</p>
      )}
      {reminder && stale.length > 0 && (
        <div className="stash-reminder" role="group" aria-label={notice}>
          <p>{notice}</p>
          <button type="button" onClick={() => reminder.onReview(!reviewing)}>
            {t(reviewing ? "stash.reviewAll" : "stash.review")}
          </button>
          <button type="button" onClick={reminder.onSnooze}>
            {t("stash.snooze", { count: snoozeDays })}
          </button>
        </div>
      )}
      {picked.length > 0 && (
        <div className="stash-picked-bar" role="group" aria-label={t("stash.selectedCount", { count: picked.length })}>
          <span>{t("stash.selectedCount", { count: picked.length })}</span>
          <button
            className="stash-delete"
            disabled={busy || loading}
            onClick={() => onDeletePicked?.()}
            title={t("stash.deleteTitle", { count: picked.length })}
          >
            <Icon name="trash-2" size={13} />
            {t("common.delete")}
          </button>
          <button
            className="icon-button"
            aria-label={t("stash.clearSelection")}
            title={t("stash.clearSelection")}
            onClick={onClearPicked}
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      )}
      {(reviewing ? stale : stashes).map((stash) => (
        <LayoutDetails
          section={`stash:${stash.id}`}
          defaultOpen={false}
          className={`stash-entry${selected === stash.id ? " stash-entry-selected" : ""}${picked.includes(stash.id) ? " stash-entry-picked" : ""}`}
          key={stash.id}
          onToggle={(event) => {
            // One stash open at a time: opening one closes the others.
            const entry = event.currentTarget;
            if (entry.open)
              entry.parentElement
                ?.querySelectorAll<HTMLDetailsElement>(":scope > .stash-entry[open]")
                .forEach((other) => {
                  if (other !== entry) other.open = false;
                });
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            event.currentTarget.open = true;
            const entry = event.currentTarget;
            requestAnimationFrame(() => entry.querySelector<HTMLButtonElement>("button")?.focus());
          }}
        >
          <summary
            title={`${stash.selector} · ${stash.message}${age(stash) ? `\n${t("stash.createdAt", { date: age(stash)!.date })}` : ""}${onPick ? `\n${t("stash.multiSelectHint", { modifier: modifierKey })}` : ""}`}
            onMouseDown={(event) => {
              if (onPick && event.shiftKey) event.preventDefault();
            }}
            onClick={(event) => {
              const toggle = event.metaKey || event.ctrlKey;
              if (onPick && (toggle || event.shiftKey)) {
                event.preventDefault();
                onPick({ id: stash.id, toggle, range: event.shiftKey });
                return;
              }
              if (picked.length) onClearPicked?.();
              onReveal?.(stash);
            }}
          >
            <Icon name="archive" size={14} />
            <span>{stash.message}</span>
            {age(stash) && <small>{age(stash)!.label}</small>}
            <Icon name="chevron-down" size={12} />
          </summary>
          <div className="stash-entry-actions" role="group" aria-label={t("stash.actionsFor", { name: stash.message })}>
            <small>
              {stash.selector} · {stash.id.slice(0, 7)}
            </small>
            <button
              disabled={busy || loading}
              onClick={() => onAction(stash, "apply")}
              aria-label={t("stash.apply")}
              title={t("stash.applyDescription")}
            >
              <Icon name="archive-restore" size={14} />
              {t("stash.applyShort")}
            </button>
            <button
              disabled={busy || loading}
              onClick={() => onAction(stash, "pop")}
              aria-label={t("stash.pop")}
              title={t("stash.popDescription")}
            >
              <Icon name="archive-restore" size={14} />
              {t("stash.popShort")}
            </button>
            <button
              className="stash-delete"
              disabled={busy || loading}
              onClick={() => onAction(stash, "drop")}
              aria-label={t("stash.delete")}
            >
              <Icon name="x" size={14} />
              {t("common.delete")}
            </button>
            {reminder && stale.some(({ id }) => id === stash.id) && (
              <button onClick={() => reminder.onIgnore(stash)}>
                <Icon name="eye-off" size={14} />
                {t("stash.ignore")}
              </button>
            )}
          </div>
        </LayoutDetails>
      ))}
    </LayoutDetails>
  );
}
