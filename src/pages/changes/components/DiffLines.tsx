import { useI18n } from "@/core/i18n/i18n";
import type { MouseEvent as ReactMouseEvent } from "react";
import { isSelectableDiffLine, type DiffLine } from "../utils/diff";
import type { HighlightedDiff } from "../utils/syntax";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { HunkAction } from "../types/changes.types";

export function CodeText({ line, side, syntax }: { line: DiffLine; side: "old" | "new"; syntax: HighlightedDiff }) {
  const { t } = useI18n();
  const number = side === "old" ? line.oldLine : line.newLine;
  const html = number === null ? undefined : syntax[side].get(number);
  return (
    <>
      {html === undefined ? line.text : <span dangerouslySetInnerHTML={{ __html: html }} />}
      {line.noNewline && (
        <span className="diff-newline-note">
          {"  "}
          {t("diff.noNewlineAtEofMarker")}
        </span>
      )}
    </>
  );
}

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

export function LineSign({
  line,
  selectable,
  selected,
  onToggle,
}: {
  line: DiffLine | null;
  selectable: boolean;
  selected: boolean;
  onToggle?: (shiftKey: boolean) => void;
}) {
  const { t } = useI18n();
  const sign = line?.kind === "added" ? "+" : line?.kind === "removed" ? "−" : " ";
  if (!selectable || !onToggle)
    return (
      <span className="diff-sign" aria-hidden="true">
        {sign}
      </span>
    );
  const lineNumber = line?.kind === "removed" ? line.oldLine : line?.newLine;
  const label =
    lineNumber === null || lineNumber === undefined
      ? t("hunk.toggleLineGeneric")
      : t("hunk.toggleLine", { line: lineNumber });
  return (
    <button
      type="button"
      className={`diff-sign diff-line-toggle${selected ? " is-selected" : ""}`}
      aria-pressed={selected}
      aria-label={label}
      title={t("hunk.toggleLineHint")}
      onMouseDown={(event) => {
        if (event.shiftKey) event.preventDefault();
      }}
      onClick={(event) => {
        event.stopPropagation();
        onToggle(event.shiftKey);
      }}
    >
      {sign}
    </button>
  );
}

export function CodeCell({
  line,
  side,
  syntax,
  lineNumbers,
  selectable,
  selected,
  onToggle,
  onContextMenu,
}: {
  line: DiffLine | null;
  side: "old" | "new";
  syntax: HighlightedDiff;
  lineNumbers: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: (shiftKey: boolean) => void;
  onContextMenu?: (event: ReactMouseEvent) => void;
}) {
  const active = !!selectable && isSelectableDiffLine(line);
  const selectedClass = selected ? " is-selected" : "";
  return (
    <>
      {lineNumbers && (
        <td
          className={`diff-number${active ? " is-selectable" : ""}${selectedClass}`}
          data-selected={selected ? "true" : undefined}
          onMouseDown={
            active
              ? (event) => {
                  if (event.shiftKey) event.preventDefault();
                }
              : undefined
          }
          onClick={active && onToggle ? (event) => onToggle(event.shiftKey) : undefined}
          onContextMenu={active ? onContextMenu : undefined}
        >
          {side === "old" ? line?.oldLine : line?.newLine}
        </td>
      )}
      <td
        className={`diff-code ${line?.kind ?? "gap"}${selectedClass}`}
        data-selected={selected ? "true" : undefined}
        onContextMenu={active ? onContextMenu : undefined}
      >
        <LineSign line={line} selectable={active} selected={!!selected} onToggle={onToggle} />
        {line && <CodeText line={line} side={side} syntax={syntax} />}
      </td>
    </>
  );
}

export function SplitBlockLine({
  line,
  side,
  syntax,
  lineNumbers,
  selectable,
  selected,
  onToggle,
  onContextMenu,
}: {
  line: DiffLine;
  side: "old" | "new";
  syntax: HighlightedDiff;
  lineNumbers: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: (shiftKey: boolean) => void;
  onContextMenu?: (event: ReactMouseEvent) => void;
}) {
  const active = !!selectable && isSelectableDiffLine(line);
  const selectedClass = selected ? " is-selected" : "";
  return (
    <div className={`diff-split-line${selectedClass}`} data-selected={selected ? "true" : undefined}>
      {lineNumbers && (
        <div
          className={`diff-number${active ? " is-selectable" : ""}${selectedClass}`}
          data-selected={selected ? "true" : undefined}
          onMouseDown={
            active
              ? (event) => {
                  if (event.shiftKey) event.preventDefault();
                }
              : undefined
          }
          onClick={active && onToggle ? (event) => onToggle(event.shiftKey) : undefined}
          onContextMenu={active ? onContextMenu : undefined}
        >
          {side === "old" ? line.oldLine : line.newLine}
        </div>
      )}
      <div
        className={`diff-code ${line.kind}${selectedClass}`}
        data-selected={selected ? "true" : undefined}
        onContextMenu={active ? onContextMenu : undefined}
      >
        <LineSign line={line} selectable={active} selected={!!selected} onToggle={onToggle} />
        <CodeText line={line} side={side} syntax={syntax} />
      </div>
    </div>
  );
}
