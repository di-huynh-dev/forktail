import type { Discussion } from "../types/merge-requests.types";
import type { AiFinding, Finding, Mark, Row } from "../types/review.types";
import { keyOf, positionOf, positionPath, visibleDiscussions } from "./discussions";

const nearLines = 3;
const commitLimit = 20;

const ruleOf = (finding: Finding) =>
  finding.source === "machine" ? finding.check : finding.rule && `${finding.set}|${finding.rule}`;

export const placeOf = ({ path, line }: Pick<Finding, "path" | "line">): string | null =>
  path === null || line === null ? path : `${path}:${line}`;

export const generalBody = (finding: Pick<Finding, "path" | "line">, text: string) =>
  finding.path !== null && finding.line !== null ? `\`${placeOf(finding)}\`: ${text}` : text;

export function same(a: Finding, b: Finding): boolean {
  if (a.source !== b.source || a.path !== b.path) return false;
  const [one, two] = [ruleOf(a), ruleOf(b)];
  if (a.path === null) return one === two;
  if (a.code && a.code === b.code && (one === two || !one || !two)) return true;
  return !!one && one === two && a.line !== null && b.line !== null && Math.abs(a.line - b.line) <= nearLines;
}

export function pairUp<A extends Finding, B extends Finding>(from: A[], to: B[]): Map<A, B> {
  const pairs = from.flatMap((a) =>
    to
      .filter((b) => same(a, b))
      .map((b) => ({
        a,
        b,
        cost: [a.code === b.code ? 0 : 1, ruleOf(a) === ruleOf(b) ? 0 : 1, Math.abs((a.line ?? 0) - (b.line ?? 0))],
      })),
  );
  pairs.sort((x, y) => x.cost[0] - y.cost[0] || x.cost[1] - y.cost[1] || x.cost[2] - y.cost[2]);
  const matched = new Map<A, B>();
  const taken = new Set<B>();
  for (const { a, b } of pairs)
    if (!matched.has(a) && !taken.has(b)) {
      matched.set(a, b);
      taken.add(b);
    }
  return matched;
}

function marksOf(findings: Finding[], marks: Mark[]): Map<Finding, Mark> {
  const byFinding = new Map(marks.map((mark) => [mark.finding, mark]));
  return new Map(
    [...pairUp([...byFinding.keys()], findings)].map(([marked, finding]) => [finding, byFinding.get(marked)!]),
  );
}

export function bodyOf(finding: Finding, text: string): string {
  const place = finding.path !== null && finding.line === null ? `\`${finding.path}\`: ` : "";
  const rule = finding.source === "ai" && /[a-z]/i.test(finding.rule ?? "") ? ` (${finding.rule})` : "";
  const commits = finding.source === "machine" ? finding.commits.slice(0, commitLimit) : [];
  const list = commits.map(({ id, title }) => `- ${id.slice(0, 8)} \`${title.replace(/`/g, "'")}\``);
  return [`${place}${text}${rule}`, ...(list.length ? ["", ...list] : [])].join("\n");
}

export function rowsOf({
  findings,
  marks,
  say,
  head,
  discussions,
  username,
}: {
  findings: Finding[];
  marks: Mark[];
  say: (finding: Finding) => string;
  head: string;
  discussions: Discussion[];
  username: string;
}): Row[] {
  const marked = marksOf(findings, marks);
  const threads = new Map<string, { body: string; mine: boolean }[]>();
  for (const discussion of visibleDiscussions(discussions)) {
    const position = positionOf(discussion);
    if (position && position.head_sha !== head) continue;
    const key = position ? `${positionPath(position)}|${keyOf(position)}` : "";
    const [{ body, author }] = discussion.notes;
    threads.set(key, [...(threads.get(key) ?? []), { body: body.trim(), mine: author?.username === username }]);
  }
  return findings.map((finding) => {
    const mark = marked.get(finding);
    const text = mark?.text ?? bodyOf(finding, say(finding));
    const placed = finding.path !== null && finding.line !== null;
    const general = threads.get("") ?? [];
    const here = placed ? (threads.get(`${finding.path}|new:${finding.line}`) ?? []) : general;
    const said = (list: typeof here, words: string) => list.some(({ body, mine }) => mine && body === words);
    const inThread = said(here, text.trim()) || said(general, generalBody(finding, text.trim()));
    const sent = mark?.sent === "yes" || inThread;
    return {
      finding,
      text,
      edited: mark?.text != null,
      state: sent ? "sent" : mark?.skipped ? "skipped" : mark?.sent === "unsure" ? "unsure" : "open",
      talked: placed && here.length > 0,
      old: finding.source === "ai" && finding.head !== head,
    };
  });
}

type Choice = Pick<Row, "state" | "old" | "talked">;
export const canSend = ({ state, old }: Choice) => state === "open" && !old;
export const canPick = (row: Choice) => canSend(row) && !row.talked;

export const moveLines = (findings: AiFinding[], lines: (number | null)[], head: string): AiFinding[] =>
  findings.map((finding, index) => (finding.head === head ? finding : { ...finding, line: lines[index] ?? null }));

export function goneOf(findings: Finding[], marks: Mark[]): Mark[] {
  const matched = new Set(marksOf(findings, marks).values());
  return marks.filter((mark) => mark.text !== null && mark.sent === "no" && !mark.skipped && !matched.has(mark));
}

export function withMark(
  marks: Mark[],
  findings: Finding[],
  finding: Finding,
  change: Partial<Omit<Mark, "finding">>,
): Mark[] {
  const { id } = finding;
  const current = findings.find((item) => item.id === id);
  const before = (current && marksOf(findings, marks).get(current)) ?? marks.find((mark) => mark.finding.id === id);
  const after: Mark = { text: null, skipped: false, sent: "no", ...before, ...change, finding };
  const empty = after.text === null && !after.skipped && after.sent === "no";
  if (!before) return empty ? marks : [...marks, after];
  return marks.flatMap((mark) => (mark !== before ? [mark] : empty ? [] : [after]));
}

export function arrivedIn(marks: Mark[], rows: Row[]): Mark[] {
  const sent = new Set(rows.filter(({ state }) => state === "sent").map(({ finding }) => finding.id));
  const arrived = (mark: Mark) => mark.sent === "unsure" && sent.has(mark.finding.id);
  return marks.some(arrived) ? marks.map((mark) => (arrived(mark) ? { ...mark, sent: "yes" } : mark)) : marks;
}
