import { useEffect, useMemo, useRef, useState } from "react";
import Skeleton from "@/core/components/feedback/Skeleton";
import { DiffModeSwitch, FileBrowser } from "@/core/components/files/FileBrowser";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { parsePatch } from "@/core/diff/diff";
import { highlightDiff } from "@/core/diff/syntax";
import type { HostTarget } from "@/core/hosting/hosting";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import { useMergeRequestDiff, useMergeRequestFiles } from "../hooks/use-merge-request-changes";
import { useReviewKeys } from "../hooks/use-review-keys";
import { useViewedFiles } from "../hooks/use-viewed-files";
import type { DiffRefs, Discussion, DiscussionActions, LineFocus, NewPosition } from "../types/merge-requests.types";
import { commentsByFile, linePosition, placeDiscussions, visibleDiscussions } from "../utils/discussions";
import { stepFile } from "../utils/viewed";
import CommentForm from "./CommentForm";
import MergeRequestDiffTable from "./MergeRequestDiffTable";
import MergeRequestDiscussion from "./MergeRequestDiscussion";
import "./MergeRequestChanges.css";

const noHighlight = { old: new Map<number, string>(), new: new Map<number, string>() };

export default function MergeRequestChanges({
  active,
  viewedKey,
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
  active: boolean;
  viewedKey: string;
  target: HostTarget;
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
  const { viewed, toggle } = useViewedFiles(viewedKey, refs.head_sha);
  const list = files?.value ?? [];
  const previous = file && stepFile(list, file.path, -1);
  const next = file && stepFile(list, file.path, 1);
  const seen = list.filter(({ path }) => viewed.has(path)).length;
  const show = (target: typeof file) => target && onFocus({ path: target.path, key: null });
  useReviewKeys(active && !!file, {
    j: () => show(next),
    k: () => show(previous),
    v: () => file && toggle(file.path),
  });
  useEffect(() => setOpen(null), [file?.path]);
  useEffect(() => {
    if (!scroll.current || !diff?.value) return;
    const line = wanted && scroll.current.querySelector<HTMLElement>(`[data-line="${wanted}"]`);
    const row = (wanted && scroll.current.querySelector(`[data-notes="${wanted}"]`)) || line;
    if (row) row.scrollIntoView({ block: "center" });
    else scroll.current.scrollTop = 0;
    const focused = document.activeElement;
    if (line && (!focused || focused.contains(line) || focused.closest("[hidden]")))
      line.focus({ preventScroll: true });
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
    <FileBrowser
      files={files.value}
      file={file}
      onSelect={(path) => onFocus({ path, key: null })}
      summary={
        <div className="merge-request-progress">
          <span role="status">{t("mergeRequests.viewedCount", { count: seen, total: list.length })}</span>
          {(
            [
              ["previousFile", "K", "arrow-up", previous],
              ["nextFile", "J", "arrow-down", next],
            ] as const
          ).map(([label, key, icon, step]) => (
            <button
              key={label}
              type="button"
              className="icon-button"
              aria-label={t(`mergeRequests.${label}`)}
              aria-keyshortcuts={key}
              title={`${t(`mergeRequests.${label}`)} (${key})`}
              disabled={!step}
              onClick={() => show(step)}
            >
              <Icon name={icon} size={13} />
            </button>
          ))}
        </div>
      }
      extra={({ path }) => {
        const comments = counts.get(path);
        return (
          <>
            {comments !== undefined && (
              <span className="merge-request-count" aria-label={t("mergeRequests.commentsInFile", { count: comments })}>
                {comments}
              </span>
            )}
            {viewed.has(path) && (
              <span className="merge-request-viewed" role="img" aria-label={t("mergeRequests.viewed")}>
                <Icon name="check" size={12} />
              </span>
            )}
          </>
        );
      }}
      bar={
        <>
          <label title={t("mergeRequests.viewedHint")}>
            <input
              type="checkbox"
              aria-keyshortcuts="V"
              checked={viewed.has(file.path)}
              onChange={() => toggle(file.path)}
            />
            <span>{t("mergeRequests.viewed")}</span>
          </label>
          <label>
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(event) => setIgnoreWhitespace(event.target.checked)}
            />
            <span>{t("diff.ignoreWhitespace")}</span>
          </label>
          <DiffModeSwitch mode={mode} onChange={setMode} />
        </>
      }
    >
      <div ref={scroll} className="file-browser-scroll" key={file.path}>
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
                  draftKey={`line:${target.instance}${target.path}!${iid}:${refs.head_sha}:${file.path}:${open}`}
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
    </FileBrowser>
  );
}
