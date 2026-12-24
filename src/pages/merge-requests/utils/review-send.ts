import { parsePatch, type FileDiff } from "@/core/diff/diff";
import type { DiffRefs } from "../types/merge-requests.types";
import type { Outgoing, Row, SendState } from "../types/review.types";
import { linePosition } from "./discussions";
import { generalBody, placeOf } from "./review-rows";

export type Sent = { sent: "yes" | "no" | "unsure"; reason: string | null };

export async function sendInOrder(
  items: Outgoing[],
  send: (item: Outgoing) => Promise<Sent>,
  onState: (id: string, state: SendState) => void,
  stopped: () => boolean,
): Promise<boolean> {
  for (const item of items) {
    if (stopped()) return false;
    onState(item.id, { state: "sending" });
    const { sent, reason } = await send(item);
    if (sent !== "yes") {
      onState(item.id, { state: sent === "no" ? "failed" : "unsure", reason });
      return false;
    }
    onState(item.id, { state: "sent" });
  }
  return true;
}

export function outgoingOf(
  { finding, text }: Pick<Row, "finding" | "text">,
  file: Pick<FileDiff, "path" | "originalPath" | "patch"> | null,
  refs: DiffRefs,
  name: string,
): Outgoing {
  const words = text.trim();
  const wanted = finding.line;
  const lines = file && wanted !== null ? parsePatch(file.patch).flatMap((hunk) => hunk.lines) : [];
  const line = lines.find(({ newLine }) => newLine === wanted);
  return {
    id: finding.id,
    place: placeOf(finding) ?? name,
    body: line ? words : generalBody(finding, words),
    position: file && line ? linePosition(line, refs, file) : null,
  };
}
