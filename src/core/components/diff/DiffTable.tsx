import { Fragment, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { CodeText, LineSign } from "./DiffLines";
import { splitColumns, splitRows, type DiffHunk, type DiffLine } from "@/core/diff/diff";
import type { HighlightedDiff } from "@/core/diff/syntax";
import { useI18n } from "@/core/i18n/i18n";
import "./DiffTable.css";

type Side = "old" | "new";

export function DiffTable({
  hunks,
  syntax,
  mode,
  wordWrap,
  tabWidth,
  lead,
  below,
  onKeyDown,
}: {
  hunks: DiffHunk[];
  syntax: HighlightedDiff;
  mode: "inline" | "split";
  wordWrap: boolean;
  tabWidth: number;
  lead?: (line: DiffLine) => ReactNode;
  below?: (shown: (DiffLine | null)[], columns: number) => ReactNode;
  onKeyDown?: (event: KeyboardEvent<HTMLTableElement>) => void;
}) {
  const { t } = useI18n();
  const split = mode === "split";
  const columns = Math.max(1, ...hunks.map((hunk) => (split && !wordWrap ? splitColumns(hunk.lines, tabWidth) : 1)));
  const style: CSSProperties | undefined =
    split && !wordWrap ? { width: `max(560px, 100%, calc(2 * (81px + ${columns}ch)))` } : undefined;

  const code = (line: DiffLine | null, side: Side) => (
    <td className={`diff-code ${line?.kind ?? "gap"}`}>
      {line && (side === "new" || line.kind === "removed") && lead?.(line)}
      <LineSign line={line} selectable={false} selected={false} />
      {line?.kind === "note" ? t("diff.noNewlineAtEof") : line && <CodeText line={line} side={side} syntax={syntax} />}
    </td>
  );
  return (
    <table
      className={`diff-table ${mode} has-line-numbers readable-diff${wordWrap ? " wrap" : ""}`}
      style={style}
      aria-label={t("diff.changedLines")}
      onKeyDown={onKeyDown}
    >
      <colgroup>
        <col className="number-column" />
        {split && <col />}
        <col className="number-column" />
        <col />
      </colgroup>
      {hunks.map((hunk, index) => (
        <tbody key={index}>
          <tr className="diff-hunk">
            <td colSpan={split ? 4 : 3}>{hunk.header}</td>
          </tr>
          {split
            ? splitRows(hunk.lines).map(({ left, right }, row) => (
                <Fragment key={row}>
                  <tr>
                    <td className="diff-number">{left?.oldLine}</td>
                    {code(left, "old")}
                    <td className="diff-number">{right?.newLine}</td>
                    {code(right, "new")}
                  </tr>
                  {below?.([left, right], 4)}
                </Fragment>
              ))
            : hunk.lines.map((line, row) => (
                <Fragment key={row}>
                  <tr>
                    <td className="diff-number">{line.oldLine}</td>
                    <td className="diff-number">{line.newLine}</td>
                    {code(line, line.kind === "removed" ? "old" : "new")}
                  </tr>
                  {below?.([line], 3)}
                </Fragment>
              ))}
        </tbody>
      ))}
    </table>
  );
}
