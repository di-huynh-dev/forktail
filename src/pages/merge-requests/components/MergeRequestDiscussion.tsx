import { useRef, useState, type ReactNode } from "react";
import Markdown from "@/core/components/markdown/Markdown";
import { useI18n } from "@/core/i18n/i18n";
import { parseMarkdown } from "@/core/utils/markdown";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { Discussion, DiscussionActions } from "../types/merge-requests.types";
import { isOpen } from "../utils/discussions";
import CommentForm from "./CommentForm";

export default function MergeRequestDiscussion({
  discussion,
  place,
  actions,
}: {
  discussion: Discussion;
  place?: ReactNode;
  actions?: DiscussionActions;
}) {
  const { t, locale } = useI18n();
  const [replying, setReplying] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const replyButton = useRef<HTMLButtonElement>(null);
  const resolvable = discussion.notes.some((note) => note.resolvable);
  const open = isOpen(discussion);
  const replyable = discussion.replyable !== false;
  async function toggle() {
    if (!actions || resolving) return;
    setResolving(true);
    setError(null);
    setError(await actions.onResolve(discussion.id, open));
    setResolving(false);
  }
  return (
    <article className="merge-request-discussion" data-open={resolvable ? open : undefined}>
      {(place || resolvable) && (
        <header>
          {place}
          {resolvable && (
            <span className="merge-request-state" data-tone={open ? "warning" : undefined}>
              {t(open ? "mergeRequests.unresolvedState" : "mergeRequests.resolvedState")}
            </span>
          )}
        </header>
      )}
      {discussion.notes.map((note) => (
        <div key={note.id} className="merge-request-note">
          <p className="merge-request-note-author">
            <strong>{note.author?.name ?? note.author?.username ?? "–"}</strong>{" "}
            <time dateTime={note.created_at}>{formatRelativeTime(Date.parse(note.created_at), locale)}</time>
          </p>
          <div className="merge-request-markdown">
            <Markdown blocks={parseMarkdown(note.body)} />
          </div>
        </div>
      ))}
      {error && (
        <p className="merge-request-error" role="alert">
          {error}
        </p>
      )}
      {actions && replying && (
        <CommentForm
          autoFocus
          draftKey={`reply:${discussion.id}`}
          label={t("mergeRequests.replyPlaceholder")}
          submit={t("mergeRequests.reply")}
          onSend={(text) => actions.onReply(discussion.id, text)}
          onCancel={() => {
            setReplying(false);
            requestAnimationFrame(() => replyButton.current?.focus());
          }}
        />
      )}
      {actions && !replying && (replyable || resolvable) && (
        <div className="merge-request-note-actions">
          {replyable && (
            <button ref={replyButton} type="button" onClick={() => setReplying(true)}>
              {t("mergeRequests.reply")}
            </button>
          )}
          {resolvable && (
            <button type="button" aria-disabled={resolving} onClick={() => void toggle()}>
              {t(open ? "mergeRequests.resolve" : "mergeRequests.reopen")}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
