import { Fragment, useMemo, useRef, useState, type RefObject } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { highlightedLines, languageForPath } from "@/core/diff/syntax";
import {
  changedSpan,
  escapeHtml,
  markHtml,
  textLines,
  type ConflictPart,
  type LineChoices,
  type OutputLine,
} from "../utils/conflicts";
import { isMac } from "@/core/utils/keyboard";

export type Side = "ours" | "theirs";

export type Conflict = Extract<ConflictPart, { kind: "conflict" }>;

export const sides = ["ours", "theirs"] as const;

export const letter = (side: Side) => (side === "ours" ? "A" : "B");

export const plain = (line: string) => line.replace(/\r?\n$/, "");

export const matches = (line: string, query: string) => !!query && line.toLowerCase().includes(query.toLowerCase());

// Unchanged lines kept around each conflict; longer runs fold, so lockfiles with few conflicts stay light.
export const contextLines = 3;

// Shortcut hints in the platform's own notation.
export const shortcutLabel = (name: string, shift = false) =>
  isMac ? `${shift ? "⇧" : ""}⌘${name}` : `Ctrl+${shift ? "Shift+" : ""}${name}`;

// Past this many output lines the tinted mirror and gutter cost more than they help: the textarea shows plain text.
export const mirrorLimit = 10_000;

// One HTML string per line, syntax-highlighted when the language is known and the text is small enough.
export function htmlLines(text: string, path: string): string[] {
  const language = languageForPath(path),
    lines = textLines(text).map(plain);
  if (!language || text.length > 200_000) return lines.map(escapeHtml);
  try {
    return highlightedLines(lines.join("\n"), language);
  } catch {
    return lines.map(escapeHtml);
  }
}

// A real checkbox (keyboard, screen readers) drawn as a small side-colored toggle: "+" to take, check when taken, dash when partial.
// React has no `indeterminate` attribute, so it is set on the element.
export function PickBox({
  checked,
  mixed,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  mixed: boolean;
  label: string;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <span className="merge-toggle">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        title={label}
        ref={(element) => {
          if (element) element.indeterminate = mixed;
        }}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="merge-toggle-mark" aria-hidden="true">
        <Icon name={mixed ? "minus" : checked ? "check" : "plus"} size={11} />
      </span>
    </span>
  );
}

// Every block taken from one side; a block where that side has no lines resolves to nothing.
export function takeSide(parts: ConflictPart[], choices: LineChoices, side: Side): LineChoices {
  const next = { ...choices };
  parts.forEach((part, index) => {
    if (part.kind !== "conflict") return;
    next[index] = part[side].length
      ? { ...(next[index] ?? { ours: [], theirs: [] }), [side]: part[side].map((_, i) => i) }
      : { ours: [], theirs: [] };
  });
  return next;
}

export function BranchName({ name }: { name: string }) {
  return name ? <span className="merge-branch">{name}</span> : null;
}

// Merge tool: A and B side by side on one aligned grid (one scroll), a checkbox per conflict block and per line.
export function ConflictChoices({
  parts,
  choices,
  onChange,
  disabled,
  labels = { ours: "", theirs: "" },
  whole,
  wholeDisabled = disabled,
  onWhole,
  missing,
  html,
  query = "",
}: {
  parts: ConflictPart[];
  choices: LineChoices;
  onChange: (choices: LineChoices) => void;
  disabled: boolean;
  labels?: { ours: string; theirs: string };
  whole?: Side | null;
  wholeDisabled?: boolean;
  onWhole?: (side: Side) => void;
  missing?: Partial<Record<Side, boolean>>;
  html?: Record<Side, string[]>;
  query?: string;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const blocks = parts.flatMap((part, index) => (part.kind === "conflict" ? [index] : []));
  const set = (index: number, side: Side, lines: number[]) => {
    const selected = choices[index] ?? { ours: [], theirs: [] },
      next = { ...selected, [side]: lines },
      rest = { ...choices };
    // Unticking every line puts the block back to unresolved; "Neither" is the explicit empty choice.
    if (next.ours.length || next.theirs.length) rest[index] = next;
    else delete rest[index];
    onChange(rest);
  };
  const sideAll = (side: Side, checked: boolean) => {
    if (checked) return onChange(takeSide(parts, choices, side));
    const next = { ...choices };
    for (const index of blocks) {
      const selected = next[index];
      if (!selected) continue;
      const value = { ...selected, [side]: [] };
      if (value.ours.length || value.theirs.length) next[index] = value;
      else delete next[index];
    }
    onChange(next);
  };
  // A block counts as taken from a side when all its lines are picked, or, for an empty side, when it resolves to nothing.
  const taken = (index: number, side: Side) => {
    const part = parts[index] as Conflict,
      selected = choices[index];
    return part[side].length
      ? selected?.[side].length === part[side].length
      : !!selected && !selected.ours.length && !selected.theirs.length;
  };
  const number = { ours: 0, theirs: 0 };
  const code = (side: Side, n: number, line: string) => html?.[side][n] ?? escapeHtml(plain(line));
  return (
    <div className="merge-panes" role="group" aria-label={t("conflicts.resolve")}>
      {sides.map((side) => {
        const all = blocks.every((index) => taken(index, side)),
          some = blocks.some((index) => taken(index, side) || !!choices[index]?.[side].length);
        return (
          <div key={side} className={`merge-pane-head ${side}`}>
            <PickBox
              checked={all}
              mixed={some && !all}
              disabled={disabled}
              label={t("conflicts.takeAllFromSide", { side: letter(side) })}
              onChange={(checked) => sideAll(side, checked)}
            />
            <span className="merge-side-tag" aria-hidden="true">
              {letter(side)}
            </span>
            <span className="merge-pane-title">
              <strong>{t(side === "ours" ? "conflicts.currentVersion" : "conflicts.incomingVersion")}</strong>
              <BranchName name={labels[side]} />
            </span>
            {onWhole && (
              <button
                type="button"
                className="merge-ghost"
                disabled={wholeDisabled}
                aria-pressed={whole === side}
                title={t(side === "ours" ? "conflicts.useWholeCurrent" : "conflicts.useWholeIncoming")}
                onClick={() => onWhole(side)}
              >
                {t("conflicts.useWholeFile")}
                {missing?.[side] && ` · ${t("file.delete")}`}
              </button>
            )}
          </div>
        );
      })}
      {parts.map((part, index) => {
        if (part.kind === "context") {
          const lines = textLines(part.text),
            start = { ...number };
          number.ours += lines.length;
          number.theirs += lines.length;
          const head = index === 0 ? 0 : contextLines,
            tail = index === parts.length - 1 ? 0 : contextLines,
            hidden = lines.length - head - tail;
          // A search hit inside the fold opens it, so every match stays reachable.
          const folded =
            hidden > contextLines * 2 &&
            !expanded.has(index) &&
            !lines.slice(head, head + hidden).some((line) => matches(line, query));
          const row = (side: Side, i: number) => (
            <div className={`merge-line${matches(lines[i], query) ? " is-match" : ""}`} key={i}>
              <span className="merge-check" />
              <span className="merge-number">{start[side] + i + 1}</span>
              <code dangerouslySetInnerHTML={{ __html: code(side, start[side] + i, lines[i]) || " " }} />
            </div>
          );
          const range = (from: number, to: number, side: Side) =>
            Array.from({ length: to - from }, (_, i) => row(side, from + i));
          return (
            <Fragment key={index}>
              {sides.map((side) => (
                <div key={side} className={`merge-cell is-context ${side}`}>
                  {folded ? (
                    <>
                      {range(0, head, side)}
                      <button
                        type="button"
                        className="merge-fold"
                        title={t("conflicts.showUnchangedLines")}
                        onClick={() => setExpanded((value) => new Set(value).add(index))}
                      >
                        <Icon name="ellipsis" size={13} />
                        {t("conflicts.unchangedLines", { count: hidden })}
                      </button>
                      {range(lines.length - tail, lines.length, side)}
                    </>
                  ) : (
                    range(0, lines.length, side)
                  )}
                </div>
              ))}
            </Fragment>
          );
        }
        const block = blocks.indexOf(index) + 1,
          selected = choices[index],
          start = { ...number };
        number.ours += part.ours.length;
        number.theirs += part.theirs.length;
        const both = !!selected?.ours.length && !!selected.theirs.length;
        return (
          <Fragment key={index}>
            <div className={`merge-hunk-bar ${selected ? "is-resolved" : "is-open"}`} data-conflict={block}>
              {sides.map((side) => {
                const lines = part[side],
                  chosen = selected?.[side] ?? [];
                // A side with no lines can still be taken: it resolves the block to nothing, like "Neither".
                const empty = lines.length === 0;
                const take = (checked: boolean) => {
                  if (!empty) return set(index, side, checked ? lines.map((_, i) => i) : []);
                  const rest = { ...choices };
                  if (checked) rest[index] = { ours: [], theirs: [] };
                  else delete rest[index];
                  onChange(rest);
                };
                return (
                  <div key={side} className="merge-hunk-half">
                    {side === "ours" && (
                      <span className="merge-hunk-title">
                        <Icon name={selected ? "circle-check" : "git-merge"} size={13} />
                        <strong>{t("conflicts.number", { number: block })}</strong>
                        <span className="merge-hunk-state">
                          {selected ? t("conflicts.resolved") : t("conflicts.unresolved")}
                        </span>
                      </span>
                    )}
                    <label className="merge-block-pick">
                      <PickBox
                        checked={taken(index, side)}
                        mixed={chosen.length > 0 && chosen.length < lines.length}
                        disabled={disabled}
                        label={t("conflicts.takeBlockFromSide", { block, side: letter(side) })}
                        onChange={take}
                      />
                      <span className="merge-side-tag" aria-hidden="true">
                        {letter(side)}
                      </span>
                      <span className="merge-block-label">
                        <strong>{t("conflicts.takeSide", { side: letter(side) })}</strong>
                        <span>
                          {empty ? t("conflicts.removesLines") : t("conflicts.lineCount", { count: lines.length })}
                        </span>
                      </span>
                    </label>
                    {side === "theirs" && (
                      <span className="merge-hunk-actions">
                        {both && (
                          <button
                            type="button"
                            className="merge-ghost"
                            disabled={disabled}
                            title={t("conflicts.swapOrder")}
                            onClick={() =>
                              onChange({ ...choices, [index]: { ...selected!, theirsFirst: !selected!.theirsFirst } })
                            }
                          >
                            {selected!.theirsFirst ? t("conflicts.orderBThenA") : t("conflicts.orderAThenB")}
                          </button>
                        )}
                        <button
                          type="button"
                          className="merge-ghost"
                          disabled={disabled}
                          aria-pressed={!!selected && !selected.ours.length && !selected.theirs.length}
                          onClick={() => onChange({ ...choices, [index]: { ours: [], theirs: [] } })}
                        >
                          {t("conflicts.neither")}
                        </button>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {sides.map((side) => {
              const lines = part[side],
                other = part[side === "ours" ? "theirs" : "ours"],
                chosen = selected?.[side] ?? [];
              return (
                <div key={side} className={`merge-cell is-conflict ${side}${selected ? " is-resolved" : ""}`}>
                  {lines.map((line, i) => {
                    const span = other[i] === undefined ? null : changedSpan(line, other[i]);
                    const markup = span
                      ? markHtml(
                          code(side, start[side] + i, line),
                          span.start,
                          side === "ours" ? span.endA : span.endB,
                          "merge-word",
                        )
                      : code(side, start[side] + i, line);
                    return (
                      <label
                        className={`merge-line is-change${chosen.includes(i) ? " is-picked" : ""}${matches(line, query) ? " is-match" : ""}`}
                        key={i}
                      >
                        <span className="merge-check">
                          <PickBox
                            checked={chosen.includes(i)}
                            mixed={false}
                            disabled={disabled}
                            label={t("conflicts.includeLine", { line: i + 1, block, side: letter(side) })}
                            onChange={(checked) =>
                              set(
                                index,
                                side,
                                checked ? [...chosen, i].sort((a, b) => a - b) : chosen.filter((n) => n !== i),
                              )
                            }
                          />
                        </span>
                        <span className="merge-number">{start[side] + i + 1}</span>
                        <code dangerouslySetInnerHTML={{ __html: markup || " " }} />
                      </label>
                    );
                  })}
                </div>
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
}

// The result is a plain textarea with transparent text; a mirror behind it draws syntax colors, the origin tint and line numbers.
export function OutputEditor({
  value,
  sources,
  path,
  query,
  disabled,
  editor,
  onChange,
}: {
  value: string;
  sources: OutputLine["source"][] | null;
  path: string;
  query: string;
  disabled: boolean;
  editor: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const mirror = useRef<HTMLPreElement>(null),
    gutter = useRef<HTMLDivElement>(null);
  const raw = useMemo(() => textLines(value), [value]);
  const lines = useMemo(() => (raw.length > mirrorLimit ? [] : htmlLines(value, path)), [raw, value, path]);
  const count = raw.length + (value === "" || value.endsWith("\n") ? 1 : 0),
    plainText = count > mirrorLimit;
  return (
    <div className="merge-output-editor">
      {!plainText && (
        <div ref={gutter} className="merge-output-gutter" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
      )}
      <div className={`merge-output-code${plainText ? " is-plain" : ""}`}>
        {!plainText && (
          <pre ref={mirror} className="merge-output-mirror" aria-hidden="true">
            {lines.map((line, i) => (
              <span
                key={i}
                className={`${sources?.[i] ? `is-${sources[i]}` : ""}${matches(raw[i] ?? "", query) ? " is-match" : ""}`}
                dangerouslySetInnerHTML={{ __html: line || " " }}
              />
            ))}
          </pre>
        )}
        <textarea
          ref={editor}
          id="conflict-result"
          aria-label={t("conflicts.outputLabel")}
          value={value}
          disabled={disabled}
          spellCheck={false}
          wrap="off"
          onScroll={(event) => {
            const { scrollTop, scrollLeft } = event.currentTarget;
            if (mirror.current) {
              mirror.current.scrollTop = scrollTop;
              mirror.current.scrollLeft = scrollLeft;
            }
            if (gutter.current) gutter.current.scrollTop = scrollTop;
          }}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
