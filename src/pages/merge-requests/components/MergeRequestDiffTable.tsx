import { useState, type KeyboardEvent, type ReactNode } from "react";
import { DiffTable } from "@/core/components/diff/DiffTable";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { DiffHunk, DiffLine } from "@/core/diff/diff";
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
  const first = hunks[0]?.lines[0];
  const [focused, setFocused] = useState<string | null>(null);
  const known = focused !== null && hunks.some((hunk) => hunk.lines.some((line) => lineKeys(line).includes(focused)));
  const stop = known ? focused : first && lineKeys(first)[0];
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
  const notes = (shown: (DiffLine | null)[], columns: number) => {
    const keyed = shown.flatMap((line) => (line ? lineKeys(line).map((key) => ({ key, line })) : []));
    const distinct = keyed.filter(({ key }, index) => keyed.findIndex((item) => item.key === key) === index);
    return distinct.map(({ key, line }) => {
      const discussions = lines.get(key) ?? [];
      const writing = commenting?.open === key;
      if (!discussions.length && !writing) return null;
      return (
        <tr key={key} data-notes={key}>
          <td colSpan={columns} className="merge-request-notes">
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
    <DiffTable
      hunks={hunks}
      syntax={syntax}
      mode={mode}
      wordWrap={wordWrap}
      tabWidth={tabWidth}
      lead={comment}
      below={notes}
      onKeyDown={move}
    />
  );
}
