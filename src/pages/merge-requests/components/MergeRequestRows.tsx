import { pipelineStatusKey } from "@/core/gitlab/gitlab";
import { HostScope } from "@/core/hosting/wording";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { InboxEntry } from "../types/merge-requests.types";
import { fromFork } from "../utils/merge";
import "./Reviews.css";

function Row({
  entry,
  detailed,
  onOpen,
}: {
  entry: InboxEntry;
  detailed: boolean;
  onOpen: (entry: InboxEntry) => void;
}) {
  const { t, locale } = useI18n();
  const { project, request } = entry;
  const { draft, has_conflicts, merge_status, unresolved, pipeline } = request;
  const holds = [
    ...(fromFork(request) ? [{ text: t("mergeRequests.fromFork"), tone: undefined }] : []),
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
  const number = t("mergeRequests.number", { iid: request.iid });
  return (
    <li>
      <button
        type="button"
        title={t("mergeRequests.review")}
        data-request={`${project.path} ${request.iid}`}
        onClick={() => onOpen(entry)}
      >
        <span className="merge-request-number">{detailed ? `${project.name} ${number}` : number}</span>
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
        {holds.map(({ text, tone }) => (
          <span key={text} data-tone={tone}>
            {text}
          </span>
        ))}
      </span>
    </li>
  );
}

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
  return (
    <ul id={id} className={`merge-request-rows${detailed ? " is-detailed" : ""}`} aria-label={label}>
      {entries.map((entry) => (
        <HostScope key={`${entry.project.path} ${entry.request.iid}`} wording={entry.project.target.provider}>
          <Row entry={entry} detailed={detailed} onOpen={onOpen} />
        </HostScope>
      ))}
    </ul>
  );
}
