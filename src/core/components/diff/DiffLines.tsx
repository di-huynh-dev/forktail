import { useI18n } from "@/core/i18n/i18n";
import type { MouseEvent as ReactMouseEvent } from "react";
import { isSelectableDiffLine, type DiffLine } from "@/core/diff/diff";
import type { HighlightedDiff } from "@/core/diff/syntax";
import "./DiffTable.css";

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
