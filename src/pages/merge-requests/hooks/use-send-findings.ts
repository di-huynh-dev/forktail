import { useState } from "react";
import { showToast } from "@/core/components/feedback/Toasts";
import type { FileDiff } from "@/core/diff/diff";
import type { HostTarget } from "@/core/hosting/hosting";
import { useI18n } from "@/core/i18n/i18n";
import { useLoaded } from "@/core/utils/use-loaded";
import mergeRequestsApi from "../services/api";
import type { DiffRefs, NewPosition } from "../types/merge-requests.types";
import type { Mark, Outgoing, Row } from "../types/review.types";
import { outgoingOf, type Sent } from "../utils/review-send";

async function load(path: string, rows: Row[], refs: DiffRefs, name: string): Promise<Outgoing[]> {
  const files = new Map<string, FileDiff>();
  for (const { finding } of rows) {
    if (finding.path === null || finding.line === null || files.has(finding.path)) continue;
    const args = { path, base: refs.base_sha, head: refs.head_sha, filePath: finding.path, ignoreWhitespace: false };
    files.set(finding.path, await mergeRequestsApi.diff(args));
  }
  return rows.map((row) => outgoingOf(row, files.get(row.finding.path ?? "") ?? null, refs, name));
}

export function useSendFindings({
  target,
  iid,
  refs,
  post,
  onMark,
  refresh,
}: {
  target: HostTarget;
  iid: number;
  refs: DiffRefs | null;
  post: (body: string, position: NewPosition | null) => Promise<Sent>;
  onMark: (row: Row, change: Partial<Omit<Mark, "finding">>) => void;
  refresh: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const wanted = rows && refs && JSON.stringify([attempt, refs, rows]);
  const loaded = useLoaded(wanted, () => load(target.path, rows!, refs!, t("mergeRequests.review.check.commits")));
  return {
    opened: rows !== null,
    items: loaded?.value ?? null,
    error: loaded && loaded.error !== null ? String(loaded.error) : null,
    open: setRows,
    onLoad: () => setAttempt((current) => current + 1),
    onSend: async ({ id, body, position }: Outgoing): Promise<Sent> => {
      const row = rows!.find(({ finding }) => finding.id === id)!;
      onMark(row, { sent: "unsure" });
      const result = await post(body, position);
      onMark(row, { sent: result.sent });
      return result;
    },
    onClose: (sent: number) => {
      setRows(null);
      void refresh();
      if (sent)
        showToast({
          title: t("mergeRequests.number", { iid }),
          text: t("mergeRequests.review.send.done", { count: sent }),
        });
    },
  };
}
