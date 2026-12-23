import { pipelineStatusKey } from "@/core/gitlab/gitlab";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { InboxEntry, InboxRequest } from "../types/merge-requests.types";
import "./Reviews.css";

export default function MergeRequestRows({
  id,
  label,
  entries,
  detailed = false,
  onOpen,
}: {
  id?: string;
  label: string;
  entries: InboxEntry[];
  detailed?: boolean;
  onOpen: (entry: InboxEntry) => void;
}) {
  const { t, locale } = useI18n();
  const holds = ({ draft, has_conflicts, merge_status, unresolved, pipeline }: InboxRequest) => [
    ...(draft ? [{ text: t("mergeRequests.draft"), tone: undefined }] : []),
    ...(has_conflicts ? [{ text: t("mergeRequests.conflicts"), tone: "error" }] : []),
    ...(detailed && !has_conflicts && merge_status === "can_be_merged"
      ? [{ text: t("mergeRequests.noConflicts"), tone: undefined }]
      : []),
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
    <ul id={id} className={`merge-request-rows${detailed ? " is-detailed" : ""}`} aria-label={label}>
      {entries.map((entry) => {
        const { project, request } = entry;
        return (
          <li key={`${project.path} ${request.iid}`}>
            <button
              type="button"
              title={t("mergeRequests.review")}
              data-request={`${project.path} ${request.iid}`}
              onClick={() => onOpen(entry)}
            >
              <span className="merge-request-number">
                {detailed ? `${project.name} !${request.iid}` : `!${request.iid}`}
              </span>
              <span className="merge-request-title">{request.title}</span>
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
