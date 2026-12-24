import { DisclosureSummary } from "@/core/components/icon/WorkspaceControls";
import { useState } from "react";
import Markdown from "@/core/components/markdown/Markdown";
import { pipelineStatusKey } from "@/core/gitlab/gitlab";
import type { HostUser } from "@/core/hosting/hosting";
import { useI18n } from "@/core/i18n/i18n";
import { parseMarkdown } from "@/core/utils/markdown";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { Discussion, DiscussionActions, LineFocus, MergeRequestDetail } from "../types/merge-requests.types";
import { isOpen, keyOf, positionOf, positionPath, visibleDiscussions } from "../utils/discussions";
import { fromFork, headPipeline } from "../utils/merge";
import CommentForm from "./CommentForm";
import MergeRequestDiscussion from "./MergeRequestDiscussion";
import "./MergeRequestReview.css";

export default function MergeRequestOverview({
  detail,
  draftKey = "",
  actions,
  onComment,
  onShowFile,
}: {
  detail: MergeRequestDetail;
  draftKey?: string;
  actions?: DiscussionActions;
  onComment?: (body: string) => Promise<string | null>;
  onShowFile: (focus: LineFocus) => void;
}) {
  const { t, locale } = useI18n();
  const [formKey, setFormKey] = useState(0);
  const { request, commits, approvals, pipelines } = detail;
  const discussions = visibleDiscussions(detail.discussions);
  const sorted = [...discussions].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));
  const head = headPipeline(detail);
  const names = (people: { user: HostUser }[] = []) => people.map(({ user }) => user.name || user.username);
  const approvers = names(approvals?.approved_by);
  const objectors = names(approvals?.changes_requested_by);
  const facts = [
    approvals && {
      text: approvers.length
        ? t("mergeRequests.approvedBy", { names: approvers.join(", ") })
        : t("mergeRequests.notApproved"),
      tone: approvers.length ? "success" : undefined,
    },
    objectors.length > 0 && {
      text: t("mergeRequests.changesRequestedBy", { names: objectors.join(", ") }),
      tone: "warning",
    },
    head && {
      text: t(head.earlier ? "mergeRequests.pipelineOfEarlier" : "mergeRequests.pipeline", {
        status: t(pipelineStatusKey(head.pipeline.status)),
      }),
      tone: head.pipeline.status === "failed" ? "error" : undefined,
    },
    !head && { text: t(pipelines ? "mergeRequests.notChecked" : "mergeRequests.pipelineUnreadable"), tone: "warning" },
    request.has_conflicts && { text: t("mergeRequests.conflicts"), tone: "error" },
    request.draft && { text: t("mergeRequests.draft"), tone: undefined },
    fromFork(request) && { text: t("mergeRequests.fromFork"), tone: undefined },
  ].filter((fact) => !!fact);

  const place = (discussion: Discussion) => {
    const position = positionOf(discussion);
    const path = position && positionPath(position);
    if (!position || !path) return null;
    const line = position.new_line ?? position.old_line;
    const earlier = !!position.head_sha && position.head_sha !== request.diff_refs?.head_sha;
    return (
      <>
        <button
          type="button"
          className="merge-request-place"
          title={t("mergeRequests.showInChanges")}
          onClick={() => onShowFile({ path, key: earlier ? null : keyOf(position) })}
        >
          {line === null ? path : `${path}:${line}`}
        </button>
        {earlier && <span>{t("mergeRequests.earlierVersion")}</span>}
      </>
    );
  };

  return (
    <div className="merge-request-overview">
      <ul className="merge-request-facts">
        {facts.map(({ text, tone }) => (
          <li key={text} data-tone={tone}>
            {text}
          </li>
        ))}
      </ul>
      <section className="merge-request-markdown merge-request-description">
        {request.description?.trim() ? (
          <Markdown blocks={parseMarkdown(request.description)} />
        ) : (
          <p className="merge-request-muted">{t("mergeRequests.noDescription")}</p>
        )}
      </section>
      {commits.length > 0 && (
        <details className="merge-request-commits">
          <DisclosureSummary>{t("mergeRequests.commits", { count: commits.length })}</DisclosureSummary>
          <ul>
            {commits.map((commit) => (
              <li key={commit.id}>
                <code>{commit.id.slice(0, 8)}</code>
                <span>{commit.title}</span>
                <small>
                  {commit.author_name} · {formatRelativeTime(Date.parse(commit.created_at), locale)}
                </small>
              </li>
            ))}
          </ul>
        </details>
      )}
      <section>
        <h3>{t("mergeRequests.discussions")}</h3>
        {!sorted.length && <p className="merge-request-muted">{t("mergeRequests.noComments")}</p>}
        {sorted.map((discussion) => (
          <MergeRequestDiscussion
            key={discussion.id}
            discussion={discussion}
            place={place(discussion)}
            actions={actions}
          />
        ))}
        {onComment && (
          <CommentForm
            key={formKey}
            draftKey={draftKey}
            label={t("mergeRequests.commentPlaceholder")}
            submit={t("mergeRequests.comment")}
            onSend={async (text) => {
              const failure = await onComment(text);
              if (!failure) setFormKey((current) => current + 1);
              return failure;
            }}
          />
        )}
      </section>
    </div>
  );
}
