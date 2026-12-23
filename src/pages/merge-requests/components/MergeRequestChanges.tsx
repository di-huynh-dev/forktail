import { useEffect, useMemo, useRef, useState } from "react";
import Skeleton from "@/core/components/feedback/Skeleton";
import { StatusIcon, statusLabels } from "@/core/components/files/FileRows";
import { parsePatch } from "@/core/diff/diff";
import { highlightDiff } from "@/core/diff/syntax";
import type { GitLabTarget } from "@/core/gitlab/gitlab";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import { useMergeRequestDiff, useMergeRequestFiles } from "../hooks/use-merge-request-changes";
import type { DiffRefs, Discussion, DiscussionActions, LineFocus, NewPosition } from "../types/merge-requests.types";
import { commentsByFile, linePosition, placeDiscussions, visibleDiscussions } from "../utils/discussions";
import CommentForm from "./CommentForm";
import MergeRequestDiffTable from "./MergeRequestDiffTable";
import MergeRequestDiscussion from "./MergeRequestDiscussion";
import "./MergeRequestChanges.css";

const noHighlight = { old: new Map<number, string>(), new: new Map<number, string>() };

export default function MergeRequestChanges({
  target,
  iid,
  refs,
  discussions,
  preferences,
  focus,
  actions,
  onFocus,
  onComment,
}: {
  target: GitLabTarget;
  iid: number;
  refs: DiffRefs;
  discussions: Discussion[];
  preferences: EditorPreferences;
  focus: LineFocus | null;
  actions?: DiscussionActions;
  onFocus: (focus: LineFocus) => void;
  onComment: (body: string, position: NewPosition) => Promise<string | null>;
}) {
  const { t, message } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<"inline" | "split">("inline");
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const files = useMergeRequestFiles(target, iid, refs, attempt);
  const file = files?.value?.find(({ path }) => path === focus?.path) ?? files?.value?.[0] ?? null;
  const diff = useMergeRequestDiff(target.path, refs, file?.path ?? null, ignoreWhitespace);
  const hunks = useMemo(() => parsePatch(diff?.value?.patch ?? ""), [diff?.value]);
  const syntax = useMemo(
    () => (preferences.syntaxHighlighting && file ? highlightDiff(hunks, file.path, file.originalPath) : noHighlight),
    [hunks, file, preferences.syntaxHighlighting],
  );
  const visible = useMemo(() => visibleDiscussions(discussions), [discussions]);
  const counts = useMemo(() => commentsByFile(visible), [visible]);
  const placed = file ? placeDiscussions(visible, refs.head_sha, file, hunks) : null;
  const wanted = focus?.key ?? null;
  useEffect(() => setOpen(null), [file?.path]);
  useEffect(() => {
    if (!scroll.current || !diff?.value) return;
    const row = wanted && scroll.current.querySelector(`[data-notes="${wanted}"]`);
    if (row) row.scrollIntoView({ block: "center" });
    else scroll.current.scrollTop = 0;
  }, [diff?.value, wanted]);

  if (!files) return <Skeleton rows={6} label={t("mergeRequests.readingChanges")} />;
  if (files.error)
    return (
      <div className="merge-request-failed" role="alert">
        <span>{message(files.error.replace(/^Error: /, ""))}</span>
        <button type="button" onClick={() => setAttempt((current) => current + 1)}>
          {t("common.retry")}
        </button>
      </div>
    );
  if (!file || !files.value) return <p className="merge-request-empty">{t("mergeRequests.noFiles")}</p>;

  const close = (key: string) => {
    setOpen(null);
    requestAnimationFrame(() => scroll.current?.querySelector<HTMLElement>(`[data-line="${key}"]`)?.focus());
  };
  const empty = () => {
    const value = diff?.value;
    if (!value) return null;
    if (value.binary) return t("diff.binaryFile");
    if (value.truncated) return t("diff.tooLarge");
    if (hunks.length) return null;
    if (value.message) return message(value.message);
    if (ignoreWhitespace) return t("diff.noDifferencesWithWhitespaceFilter");
    return t(value.status === "renamed" ? "diff.renamedWithoutChanges" : "diff.noTextDifferences");
  };
  const note = empty();
  return (
    <div className="merge-request-changes">
      <nav aria-label={t("mergeRequests.files")}>
        <ul>
          {files.value.map(({ path, originalPath, status }) => {
            const slash = path.lastIndexOf("/") + 1;
            const comments = counts.get(path);
            return (
              <li key={path}>
                <button
                  type="button"
                  aria-current={path === file.path ? "true" : undefined}
                  title={[t(statusLabels[status] ?? "fileStatus.modified"), originalPath, path]
                    .filter(Boolean)
                    .join(" · ")}
                  onClick={() => onFocus({ path, key: null })}
                >
                  <StatusIcon status={status} />
                  <span className="merge-request-file">
                    <span>{path.slice(slash)}</span>
                    <small>{path.slice(0, slash)}</small>
                  </span>
                  {comments !== undefined && (
                    <span
                      className="merge-request-count"
                      aria-label={t("mergeRequests.commentsInFile", { count: comments })}
                    >
                      {comments}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <section aria-label={file.path}>
        <div className="merge-request-file-bar">
          <strong title={file.path}>{file.path}</strong>
          <label>
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(event) => setIgnoreWhitespace(event.target.checked)}
            />
            <span>{t("diff.ignoreWhitespace")}</span>
          </label>
          <div className="dialog-segments" role="group" aria-label={t("mergeRequests.layout")}>
            {(["inline", "split"] as const).map((item) => (
              <button key={item} type="button" aria-pressed={item === mode} onClick={() => setMode(item)}>
                {t(item === "split" ? "diff.split" : "diff.unified")}
              </button>
            ))}
          </div>
        </div>
        <div ref={scroll} className="merge-request-scroll" key={file.path}>
          {placed && diff?.value && placed.elsewhere.length > 0 && (
            <div className="merge-request-elsewhere">
              <p>{t("mergeRequests.elsewhere")}</p>
              {placed.elsewhere.map((discussion) => (
                <MergeRequestDiscussion key={discussion.id} discussion={discussion} actions={actions} />
              ))}
            </div>
          )}
          {!diff && <Skeleton rows={8} label={t("common.loading")} />}
          {diff?.error && (
            <p className="merge-request-error" role="alert">
              {message(diff.error.replace(/^Error: /, ""))}
            </p>
          )}
          {note && <p className="diff-message">{note}</p>}
          {!note && placed && hunks.length > 0 && (
            <MergeRequestDiffTable
              hunks={hunks}
              syntax={syntax}
              mode={mode}
              wordWrap={preferences.wordWrap}
              tabWidth={preferences.tabWidth}
              lines={placed.lines}
              actions={actions}
              commenting={{
                open,
                onOpen: setOpen,
                form: (line) => (
                  <CommentForm
                    key={open}
                    autoFocus
                    draftKey={`line:${target.path}!${iid}:${refs.head_sha}:${file.path}:${open}`}
                    label={t("mergeRequests.commentLine", { line: line.newLine ?? line.oldLine ?? 0 })}
                    submit={t("mergeRequests.comment")}
                    onSend={(body) => onComment(body, linePosition(line, refs, file))}
                    onCancel={() => close(open ?? "")}
                  />
                ),
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}
