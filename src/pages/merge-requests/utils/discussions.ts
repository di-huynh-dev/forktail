import type { DiffHunk, DiffLine } from "@/core/diff/diff";
import type { DiffRefs, Discussion, NewPosition, NotePosition } from "../types/merge-requests.types";

export function visibleDiscussions(discussions: Discussion[]): Discussion[] {
  return discussions
    .map((discussion) => ({ ...discussion, notes: discussion.notes.filter((note) => !note.system) }))
    .filter((discussion) => discussion.notes.length > 0);
}

export const isOpen = (discussion: Discussion) => discussion.notes.some((note) => note.resolvable && !note.resolved);

export const positionOf = (discussion: Discussion): NotePosition | null => discussion.notes[0]?.position ?? null;

export const positionPath = (position: NotePosition) => position.new_path ?? position.old_path;

export function lineKeys(line: DiffLine): string[] {
  if (line.newLine !== null) return [`new:${line.newLine}`];
  return line.oldLine === null ? [] : [`old:${line.oldLine}`];
}

export const linePosition = (
  { oldLine, newLine }: DiffLine,
  { base_sha, start_sha, head_sha }: DiffRefs,
  file: { path: string; originalPath: string | null },
): NewPosition => ({
  base_sha,
  start_sha,
  head_sha,
  old_path: file.originalPath ?? file.path,
  new_path: file.path,
  old_line: oldLine,
  new_line: newLine,
});

export function keyOf(position: NotePosition): string | null {
  if (position.position_type !== "text") return null;
  if (position.new_line !== null) return `new:${position.new_line}`;
  return position.old_line === null ? null : `old:${position.old_line}`;
}

export function placeDiscussions(
  discussions: Discussion[],
  headSha: string,
  file: { path: string; originalPath: string | null },
  hunks: DiffHunk[],
) {
  const shown = new Map(
    hunks.flatMap((hunk) =>
      hunk.lines.flatMap((line) => {
        const [row] = lineKeys(line);
        return [...new Set([row, `old:${line.oldLine}`])].map((key) => [key, row] as const);
      }),
    ),
  );
  const lines = new Map<string, Discussion[]>();
  const elsewhere: Discussion[] = [];
  for (const discussion of discussions) {
    const position = positionOf(discussion);
    if (!position || positionPath(position) !== file.path) continue;
    const row = shown.get((position.head_sha === headSha && keyOf(position)) || "");
    if (row) lines.set(row, [...(lines.get(row) ?? []), discussion]);
    else elsewhere.push(discussion);
  }
  return { lines, elsewhere };
}

export function commentsByFile(discussions: Discussion[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const discussion of discussions) {
    const position = positionOf(discussion);
    const path = position && positionPath(position);
    if (path) counts.set(path, (counts.get(path) ?? 0) + 1);
  }
  return counts;
}
