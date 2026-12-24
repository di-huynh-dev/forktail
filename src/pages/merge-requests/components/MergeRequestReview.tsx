import { useEffect, useRef, useState } from "react";
import Skeleton from "@/core/components/feedback/Skeleton";
import { showToast } from "@/core/components/feedback/Toasts";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { ProjectProfile } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { useAiReview } from "../hooks/use-ai-review";
import { useMergeRequestActions } from "../hooks/use-merge-request-actions";
import { useMergeRequestDetail } from "../hooks/use-merge-request-detail";
import { useSendFindings } from "../hooks/use-send-findings";
import type { InboxProject, LineFocus, MergeRequest, SelectedRequest } from "../types/merge-requests.types";
import type { RuleGroup } from "../types/review.types";
import { checkIds } from "../utils/findings";
import { approvalOf, mergeBlock } from "../utils/merge";
import { viewedKey } from "../utils/viewed";
import AiReview from "./AiReview";
import ClosePage from "./ClosePage";
import MergeRequestChanges from "./MergeRequestChanges";
import MergeRequestMergeDialog from "./MergeRequestMergeDialog";
import MergeRequestOverview from "./MergeRequestOverview";
import ReviewAi from "./ReviewAi";
import ReviewPreview from "./ReviewPreview";
import ReviewRules from "./ReviewRules";
import SendFindings from "./SendFindings";
import "./MergeRequestReview.css";

export default function MergeRequestReview({
  active,
  titleId,
  project,
  iid,
  selected,
  groups,
  profile,
  preferences,
  onShow,
  onSettings,
  onBack,
  onOpenUrl,
  onMerged,
  onClose,
}: {
  active: boolean;
  titleId: string;
  project: InboxProject;
  iid: number;
  selected: SelectedRequest;
  groups: RuleGroup[];
  profile: ProjectProfile | null;
  preferences: EditorPreferences;
  onShow: (selected: SelectedRequest) => void;
  onSettings: () => void;
  onBack: () => void;
  onOpenUrl: (url: string | null) => void;
  onMerged: (request: MergeRequest, sourceKept: boolean) => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const { target, username, name } = project;
  const { sha: reviewedSha, url } = selected;
  const { detail, error, refresh } = useMergeRequestDetail(target, iid, active);
  const { comment, post, approve, merge, ...actions } = useMergeRequestActions(target, iid, refresh);
  const [view, setView] = useState<"overview" | "changes" | "review">("overview");
  const [reviewing, setReviewing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const reviewBody = useRef<HTMLDivElement>(null);
  const left = useRef<{ top: number; from: HTMLElement | null }>({ top: 0, from: null });
  useEffect(() => {
    if (view !== "review" || !reviewBody.current) return;
    reviewBody.current.scrollTop = left.current.top;
    left.current.from?.focus({ preventScroll: true });
  }, [view]);
  const show = (next: typeof view, from: HTMLElement | null = null) => {
    if (view === "review") left.current = { top: reviewBody.current?.scrollTop ?? 0, from };
    if (next === "review") setReviewing(true);
    setView(next);
  };
  useEffect(() => {
    if (selected.view !== "review") return;
    setReviewing(true);
    setView("review");
  }, [selected]);
  const [focus, setFocus] = useState<LineFocus | null>(null);
  const [version, setVersion] = useState<MergeRequest | null>(null);
  const [seen, setSeen] = useState(reviewedSha ?? null);
  const [merging, setMerging] = useState(false);
  const [approving, setApproving] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  const request = detail?.request ?? null;
  useEffect(() => {
    if (request) setVersion((current) => (current?.sha && current.diff_refs ? current : request));
  }, [request]);
  const changed = !!seen && !!request?.sha && request.sha !== seen;
  const outdated = changed || (!!request && !!version && request.sha !== version.sha);
  const reviewed = version ?? request;
  const refs = reviewed?.diff_refs ?? null;
  const ai = useAiReview({
    project,
    iid,
    reviewed,
    discussions: detail?.discussions,
    groups,
    opened: reviewing,
    visible: active && view === "review",
    onShow: () => onShow({ path: project.path, iid, view: "review" }),
  });
  const sending = useSendFindings({ target, iid, refs, post, onMark: ai.mark, refresh });
  const lock = request && request.state !== "opened" ? "closed" : outdated ? "outdated" : null;
  const openRows = ai.rows.filter(({ state }) => state === "open" || state === "unsure").length;
  const block = request && mergeBlock(request, outdated);
  const approval = detail && approvalOf(detail, username, target.provider);
  const canUnapprove = !!approval?.approved && !approval.reason;
  const noApproval = outdated ? t("mergeRequests.block.outdated") : approval?.reason && t(approval.reason);

  async function toggleApproval() {
    if (approving || !reviewed?.sha || noApproval) return;
    setApproving(true);
    const failure = await approve(canUnapprove ? null : reviewed.sha);
    setApproving(false);
    if (failure) showToast({ text: failure, title: t("mergeRequests.approveFailed"), error: true });
    else showToast({ text: t(canUnapprove ? "mergeRequests.unapproved" : "mergeRequests.approved", { iid }) });
  }
  const author = request?.author?.name ?? request?.author?.username;
  return (
    <>
      <header className="merge-request-page-header merge-request-header">
        <button
          ref={back}
          type="button"
          className="icon-button"
          aria-label={t("mergeRequests.back")}
          title={t("mergeRequests.back")}
          onClick={onBack}
        >
          <Icon name="arrow-left" />
        </button>
        <div>
          <h1 id={titleId}>
            {t("mergeRequests.number", { iid })} {request?.title}
          </h1>
          <p>
            {name}
            {request && (
              <>
                {" · "}
                <code>{request.source_branch}</code> → <code>{request.target_branch}</code>
                {author && ` · ${author}`}
                {request.created_at && ` · ${formatRelativeTime(Date.parse(request.created_at), locale)}`}
              </>
            )}
          </p>
        </div>
        {request && (
          <div className="dialog-segments" role="group" aria-label={t("mergeRequests.view")}>
            {(["overview", "changes", "review"] as const).map((item) => (
              <button key={item} type="button" aria-pressed={item === view} onClick={() => show(item)}>
                {t(`mergeRequests.view.${item}`)}
                {item === "changes" && request.changes_count && ` ${request.changes_count}`}
                {item === "review" && ai.report && ` ${openRows}`}
              </button>
            ))}
          </div>
        )}
        <ClosePage onClose={onClose} />
      </header>
      {error && (
        <div className="merge-request-failed" role="alert">
          <span>
            {t(`gitlab.error.${error.code}`)} {error.reason}
          </span>
          <button type="button" onClick={() => void refresh()}>
            {t("common.retry")}
          </button>
        </div>
      )}
      {outdated && (
        <div className="merge-request-failed" role="status">
          <span>{t(changed ? "mergeRequests.compose.changed" : "mergeRequests.newVersion")}</span>
          <button
            type="button"
            onClick={() => {
              setSeen(null);
              setVersion(request);
            }}
          >
            {t("mergeRequests.showNewVersion")}
          </button>
        </div>
      )}
      <div className="merge-request-body" data-view={view} hidden={view === "review"}>
        {!detail && !error && <Skeleton rows={8} label={t("common.loading")} />}
        {detail && view === "overview" && (
          <MergeRequestOverview
            detail={detail}
            draftKey={`general:${target.instance}${target.path}!${iid}`}
            actions={actions}
            onComment={(body) => comment(body, null)}
            onShowFile={(next) => {
              setFocus(next);
              show("changes");
            }}
          />
        )}
        {detail &&
          view === "changes" &&
          (refs ? (
            <MergeRequestChanges
              active={active}
              viewedKey={viewedKey(target, project.project, iid)}
              target={target}
              iid={iid}
              refs={refs}
              discussions={detail.discussions}
              preferences={preferences}
              focus={focus}
              actions={actions}
              onFocus={setFocus}
              onComment={comment}
            />
          ) : (
            <p className="merge-request-empty">{t("mergeRequests.noFiles")}</p>
          ))}
      </div>
      {reviewing && (
        <div ref={reviewBody} className="merge-request-body" hidden={view !== "review"}>
          {refs ? (
            <AiReview
              report={ai.report}
              error={ai.error}
              rows={ai.rows}
              gone={ai.gone}
              checksOn={ai.review.checksOff.length < checkIds.length}
              reviewedAgain={ai.run?.head === ai.head}
              lock={lock}
              rules={<ReviewRules review={ai.review} sets={ai.sets} onChange={ai.change} onSettings={onSettings} />}
              ai={
                <ReviewAi
                  on={ai.review.ai}
                  ai={ai.ai}
                  ready={!!ai.request}
                  run={ai.run}
                  head={ai.head}
                  setup={ai.setup}
                  onTurnOn={() => ai.change({ ai: true })}
                  onSettings={onSettings}
                  onReview={() => setPreviewing(true)}
                  onAgain={ai.again}
                  onStop={ai.stop}
                />
              }
              onRetry={ai.retry}
              onMark={ai.mark}
              onSilence={ai.silence}
              onForget={ai.forget}
              onSend={sending.open}
              onShowCode={(path, line, from) => {
                from.focus({ preventScroll: true });
                setFocus({ path, key: `new:${line}` });
                show("changes", from);
              }}
            />
          ) : (
            <p className="merge-request-empty">{t("mergeRequests.noFiles")}</p>
          )}
        </div>
      )}
      <footer>
        <p className="merge-request-block" id={`${titleId}-block`} role="status">
          {block && t(block)}
        </p>
        <button type="button" onClick={() => onOpenUrl(request?.web_url || url || null)}>
          <Icon name="square-arrow-out-up-right" size={14} />
          {t("pipelines.openInGitlab")}
        </button>
        {approval?.shown && (
          <button
            type="button"
            aria-disabled={approving || !!noApproval}
            title={noApproval || undefined}
            onClick={() => void toggleApproval()}
          >
            {!canUnapprove && <Icon name="check" size={14} />}
            {t(canUnapprove ? "mergeRequests.unapprove" : "mergeRequests.approve")}
          </button>
        )}
        {request?.state === "opened" && (
          <button
            type="button"
            className="primary"
            aria-disabled={!!block}
            aria-describedby={block ? `${titleId}-block` : undefined}
            onClick={() => !block && setMerging(true)}
          >
            <Icon name="git-merge" size={14} />
            {t("mergeRequests.mergeEllipsis")}
          </button>
        )}
      </footer>
      {previewing && ai.request && (
        <ReviewPreview
          request={ai.request}
          onSend={(prepared) => {
            setPreviewing(false);
            void ai.start(prepared);
          }}
          onClose={() => setPreviewing(false)}
        />
      )}
      {sending.opened && (
        <SendFindings
          iid={iid}
          items={sending.items}
          error={sending.error}
          lock={lock}
          onLoad={sending.onLoad}
          onSend={sending.onSend}
          onClose={sending.onClose}
        />
      )}
      {merging && detail && (
        <MergeRequestMergeDialog
          provider={target.provider}
          project={project.project}
          detail={detail}
          profile={profile}
          onMerge={async (removeSource, method) => {
            const { failure, sourceKept } = await merge(reviewed?.sha ?? "", removeSource, method);
            if (!failure) onMerged(detail.request, sourceKept);
            return failure;
          }}
          onClose={() => setMerging(false)}
        />
      )}
    </>
  );
}
