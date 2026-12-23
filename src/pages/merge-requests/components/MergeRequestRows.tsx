import { Icon } from "@/core/components/icon/WorkspaceControls";
import { pipelineStatusKey } from "@/core/gitlab/gitlab";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { InboxEntry, InboxRequest } from "../types/merge-requests.types";
import "./Reviews.css";

export default function MergeRequestRows({
  id,
  label,
  entries,
  onOpen,
}: {
  id?: string;
  label: string;
  entries: InboxEntry[];
  onOpen: (entry: InboxEntry) => void;
}) {
  const { t, locale } = useI18n();
  const holds = ({ has_conflicts, unresolved, pipeline }: InboxRequest) => [
    ...(has_conflicts ? [{ text: t("mergeRequests.conflicts"), tone: "error" }] : []),
    ...(unresolved ? [{ text: t("mergeRequests.unresolved", { count: unresolved }), tone: "warning" }] : []),
    ...(pipeline
      ? [
          {
            text: t("mergeRequests.pipeline", { status: t(pipelineStatusKey(pipeline.status)) }),
            tone: pipeline.status === "failed" ? "error" : undefined,
          },
        ]
      : []),
  ];
  return (
    <ul id={id} className="merge-request-rows" aria-label={label}>
      {entries.map((entry) => {
        const { request } = entry;
        return (
          <li key={request.iid}>
            <button type="button" title={t("pipelines.openInGitlab")} onClick={() => onOpen(entry)}>
              <span className="merge-request-number">!{request.iid}</span>
              <span className="merge-request-title">{request.title}</span>
              <Icon name="square-arrow-out-up-right" size={12} />
            </button>
            <span className="merge-request-branches" title={`${request.source_branch} → ${request.target_branch}`}>
              <span>{request.source_branch}</span> → <span>{request.target_branch}</span>
            </span>
            <span className="merge-request-author">
              {[
                request.author?.name ?? request.author?.username,
                request.created_at && formatRelativeTime(Date.parse(request.created_at), locale),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className="merge-request-holds">
              {holds(request).map(({ text, tone }) => (
                <span key={text} data-tone={tone}>
                  {text}
                </span>
              ))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
