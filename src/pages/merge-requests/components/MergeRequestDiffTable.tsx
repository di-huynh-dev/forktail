import { Fragment, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { CodeText, LineSign } from "@/core/components/diff/DiffLines";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { splitColumns, splitRows, type DiffHunk, type DiffLine } from "@/core/diff/diff";
import type { HighlightedDiff } from "@/core/diff/syntax";
import { useI18n } from "@/core/i18n/i18n";
import type { Discussion, DiscussionActions } from "../types/merge-requests.types";
import { lineKeys } from "../utils/discussions";
import MergeRequestDiscussion from "./MergeRequestDiscussion";
import "./MergeRequestChanges.css";

export type Commenting = {
  open: string | null;
  onOpen: (key: string) => void;
  form: (line: DiffLine) => ReactNode;
};
type Side = "old" | "new";

export default function MergeRequestDiffTable({
  hunks,
  syntax,
  mode,
  wordWrap,
  tabWidth,
  lines,
  actions,
  commenting,
}: {
  hunks: DiffHunk[];
  syntax: HighlightedDiff;
  mode: "inline" | "split";
  wordWrap: boolean;
  tabWidth: number;
  lines: Map<string, Discussion[]>;
  actions?: DiscussionActions;
  commenting?: Commenting;
}) {
  const { t } = useI18n();
  const split = mode === "split";
  const first = hunks[0]?.lines[0];
  const [focused, setFocused] = useState<string | null>(null);
  const known = focused !== null && hunks.some((hunk) => hunk.lines.some((line) => lineKeys(line).includes(focused)));
  const stop = known ? focused : first && lineKeys(first)[0];
  const columns = Math.max(1, ...hunks.map((hunk) => (split && !wordWrap ? splitColumns(hunk.lines, tabWidth) : 1)));
  const style: CSSProperties | undefined =
    split && !wordWrap ? { width: `max(560px, 100%, calc(2 * (81px + ${columns}ch)))` } : undefined;

  const comment = (line: DiffLine) => {
    const [key] = lineKeys(line);
    if (!commenting || !key) return null;
    return (
      <button
        type="button"
        className="merge-request-comment"
        tabIndex={key === stop ? 0 : -1}
        data-line={key}
        aria-label={t("mergeRequests.commentLine", { line: line.newLine ?? line.oldLine ?? 0 })}
        title={t("mergeRequests.commentLine", { line: line.newLine ?? line.oldLine ?? 0 })}
        onFocus={() => setFocused(key)}
        onClick={() => commenting.onOpen(key)}
      >
        <Icon name="plus" size={12} />
      </button>
    );
  };
  const code = (line: DiffLine | null, side: Side) => (
    <td className={`diff-code ${line?.kind ?? "gap"}`}>
      {line && (side === "new" || line.kind === "removed") && comment(line)}
      <LineSign line={line} selectable={false} selected={false} />
      {line?.kind === "note" ? t("diff.noNewlineAtEof") : line && <CodeText line={line} side={side} syntax={syntax} />}
    </td>
  );
  const notes = (shown: (DiffLine | null)[]) => {
    const keyed = shown.flatMap((line) => (line ? lineKeys(line).map((key) => ({ key, line })) : []));
    const distinct = keyed.filter(({ key }, index) => keyed.findIndex((item) => item.key === key) === index);
    return distinct.map(({ key, line }) => {
      const discussions = lines.get(key) ?? [];
      const writing = commenting?.open === key;
      if (!discussions.length && !writing) return null;
      return (
        <tr key={key} data-notes={key}>
          <td colSpan={split ? 4 : 3} className="merge-request-notes">
            <div>
              {discussions.map((discussion) => (
                <MergeRequestDiscussion key={discussion.id} discussion={discussion} actions={actions} />
              ))}
              {writing && commenting.form(line)}
            </div>
          </td>
        </tr>
      );
    });
  };
  const move = (event: KeyboardEvent<HTMLTableElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const button = event.target as HTMLElement;
    if (!step || !button.dataset.line) return;
    event.preventDefault();
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>(".merge-request-comment")];
    all[all.indexOf(button) + step]?.focus();
  };
  return (
    <table
      className={`diff-table ${mode} has-line-numbers merge-request-diff${wordWrap ? " wrap" : ""}`}
      style={style}
      aria-label={t("diff.changedLines")}
      onKeyDown={move}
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
                  {notes([left, right])}
                </Fragment>
              ))
            : hunk.lines.map((line, row) => (
                <Fragment key={row}>
                  <tr>
                    <td className="diff-number">{line.oldLine}</td>
                    <td className="diff-number">{line.newLine}</td>
                    {code(line, line.kind === "removed" ? "old" : "new")}
                  </tr>
                  {notes([line])}
                </Fragment>
              ))}
        </tbody>
      ))}
    </table>
  );
}
