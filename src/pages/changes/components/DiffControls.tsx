import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { HunkAction } from "../types/changes.types";

export function DiffNavigation({
  current,
  count,
  onNavigate,
}: {
  current: number;
  count: number;
  onNavigate: (direction: -1 | 1) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="diff-navigation" role="group" aria-label={t("diff.navigation")}>
      <button
        className="icon-button diff-previous"
        disabled={!count || current === 0}
        aria-label={t("diff.previousDifference")}
        title={t("diff.previousDifferenceShortcut")}
        onClick={() => onNavigate(-1)}
      >
        <Icon name="chevron-down" size={14} />
      </button>
      <button
        className="icon-button"
        disabled={!count || current >= count - 1}
        aria-label={t("diff.nextDifference")}
        title={t("diff.nextDifferenceShortcut")}
        onClick={() => onNavigate(1)}
      >
        <Icon name="chevron-down" size={14} />
      </button>
      <span
        role="status"
        aria-live="polite"
        aria-label={t("hunk.position", { current: count ? current + 1 : 0, total: count })}
      >
        {count ? current + 1 : 0}/{count}
      </span>
    </div>
  );
}

// Display options that don't change the diff's layout mode, shown as visible toggles so they are found without a menu.
export function DiffOptions({
  ignoreWhitespace,
  whitespaceDisabled,
  onIgnoreWhitespaceChange,
  wordWrap,
  wordWrapDisabled,
  onWordWrapChange,
}: {
  ignoreWhitespace: boolean;
  whitespaceDisabled: boolean;
  onIgnoreWhitespaceChange: (value: boolean) => void;
  wordWrap: boolean;
  wordWrapDisabled: boolean;
  onWordWrapChange: (value: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="diff-options" role="group" aria-label={t("diff.options")}>
      <button
        className="diff-wrap"
        aria-pressed={wordWrap}
        disabled={wordWrapDisabled}
        aria-label={t("diff.wordWrap")}
        title={t("diff.wordWrapDescription")}
        onClick={() => onWordWrapChange(!wordWrap)}
      >
        <Icon name="wrap-text" size={14} />
        <span className="control-label">{t("diff.wordWrapShort")}</span>
      </button>
      <button
        className="diff-whitespace"
        aria-pressed={ignoreWhitespace}
        disabled={whitespaceDisabled}
        aria-label={t("diff.ignoreWhitespace")}
        title={t("diff.ignoreWhitespaceDescription")}
        onClick={() => onIgnoreWhitespaceChange(!ignoreWhitespace)}
      >
        <Icon name="space" size={14} />
        <span className="control-label">{t("diff.ignoreWhitespaceShort")}</span>
      </button>
    </div>
  );
}

export function HunkActions({
  staged,
  disabled,
  disabledReason,
  selectedCount = 0,
  onClearSelection,
  onAction,
}: {
  staged: boolean;
  disabled: boolean;
  disabledReason?: string;
  selectedCount?: number;
  onClearSelection?: () => void;
  onAction: (action: HunkAction) => void;
}) {
  const { t } = useI18n();
  const hasSelection = selectedCount > 0;
  return (
    <span className="hunk-actions" role="group" aria-label={t("hunk.actions")}>
      {hasSelection && onClearSelection && (
        <button
          type="button"
          className="clear-line-selection"
          disabled={disabled}
          title={t("hunk.clearLineSelection")}
          onClick={onClearSelection}
        >
          {t("hunk.clearSelection")}
        </button>
      )}
      {!staged && (
        <button
          type="button"
          className="discard-hunk"
          disabled={disabled}
          title={
            disabledReason ??
            (hasSelection ? t("hunk.discardLinesDescription", { count: selectedCount }) : t("hunk.discardDescription"))
          }
          onClick={() => onAction("discard")}
        >
          {hasSelection ? t("hunk.discardLines", { count: selectedCount }) : t("hunk.discard")}
        </button>
      )}
      <button
        type="button"
        className="stage-hunk"
        disabled={disabled}
        title={
          disabledReason ??
          (hasSelection
            ? t(staged ? "hunk.unstageLinesDescription" : "hunk.stageLinesDescription", { count: selectedCount })
            : staged
              ? t("hunk.unstageDescription")
              : t("hunk.stageDescription"))
        }
        onClick={() => onAction(staged ? "unstage" : "stage")}
      >
        {hasSelection
          ? t(staged ? "hunk.unstageLines" : "hunk.stageLines", { count: selectedCount })
          : staged
            ? t("hunk.unstage")
            : t("hunk.stage")}
      </button>
    </span>
  );
}
