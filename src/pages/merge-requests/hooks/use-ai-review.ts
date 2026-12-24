import { useEffect, useEffectEvent, useState } from "react";
import { showToast } from "@/core/components/feedback/Toasts";
import { useI18n } from "@/core/i18n/i18n";
import reviewApi from "../services/review.api";
import type { Discussion, InboxProject, MergeRequest } from "../types/merge-requests.types";
import type { Finding, Mark, Prepared, ReviewRequest, ReviewRun, Row, RuleGroup } from "../types/review.types";
import { machineFindings } from "../utils/findings";
import { arrivedIn, bodyOf, goneOf, moveLines, rowsOf, withMark } from "../utils/review-rows";
import { findingsOf } from "../utils/review-runs";
import { projectKey } from "../utils/review-settings";
import { rulesFor, setsFor, setupOf, silence, unsilence } from "../utils/rule-sets";
import { viewedKey } from "../utils/viewed";
import { useMachineChecks } from "./use-machine-checks";
import { useProjectReview } from "./use-project-review";
import { useReviewConfig } from "./use-review-config";
import { changeMarks, isWatched, marksFor, reviewRuns, useReviewRun } from "./use-review-run";

const noDiscussions: Discussion[] = [];
const silencedLength = 200;

export function useAiReview({
  project: { target, project, clones, username },
  iid,
  reviewed,
  discussions = noDiscussions,
  groups,
  opened,
  visible,
  onShow,
}: {
  project: InboxProject;
  iid: number;
  reviewed: MergeRequest | null;
  discussions: Discussion[] | undefined;
  groups: RuleGroup[];
  opened: boolean;
  visible: boolean;
  onShow: () => void;
}) {
  const { t, language } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const refs = reviewed?.diff_refs ?? null;
  const settings = projectKey(target, project);
  const key = viewedKey(target, project, iid);
  const { review, change } = useProjectReview(settings);
  const { sets, ai } = useReviewConfig();
  const checks = useMachineChecks(target, iid, opened ? refs : null, reviewed?.target_branch ?? "", attempt);
  const { run, marks } = useReviewRun(key, visible);
  const machine = checks?.report ? machineFindings(checks.report, review.checksOff) : [];
  const mine = groups.filter(({ paths }) => clones.some((path) => paths.includes(path))).map(({ id }) => id);
  const request: ReviewRequest | null =
    review.ai && ai && refs && reviewed
      ? {
          path: target.path,
          remote: target.remote,
          provider: target.provider,
          iid,
          base: refs.base_sha,
          head: refs.head_sha,
          sourceBranch: reviewed.source_branch,
          targetBranch: reviewed.target_branch,
          title: reviewed.title,
          language,
          ai,
          rules: rulesFor(sets, settings, mine, review, t("mergeRequests.review.rules.ownName")),
          checksOff: review.checksOff,
          excluded: [],
        }
      : null;
  const onEnd = (ended: ReviewRun) => {
    if (isWatched(key)) return;
    const failed = !!ended.error || ended.parts.some(({ state }) => state !== "done");
    showToast({
      title: t("mergeRequests.number", { iid }),
      text: failed
        ? t("mergeRequests.review.ai.toastFailed")
        : t("mergeRequests.review.ai.toast", { count: ended.found.length }),
      error: failed,
      action: { label: t("mergeRequests.review.ai.view"), run: onShow },
    });
  };
  const head = refs?.head_sha ?? "";
  const findings: Finding[] = [...machine, ...(run ? findingsOf(run) : [])];
  const say = (finding: Finding) =>
    finding.source === "ai"
      ? finding.comment
      : t(`mergeRequests.review.text.${finding.check}`, { count: finding.commits.length });
  const mark = ({ finding }: Pick<Row, "finding">, value: Partial<Omit<Mark, "finding">>) => {
    const same = value.text === bodyOf(finding, say(finding));
    const next = same ? { ...value, text: null } : value;
    changeMarks(key, (current) => withMark(current, findings, finding, next));
  };
  const rows = rowsOf({ findings, marks, say, head, discussions, username });
  const settled = arrivedIn(marks, rows) === marks;
  const confirmArrived = useEffectEvent(() => changeMarks(key, (current) => arrivedIn(current, rows)));
  useEffect(() => {
    if (!settled) confirmArrived();
  }, [settled]);
  const silenceRow = (row: Row) => {
    const { finding } = row;
    if (finding.source === "machine") {
      const { check } = finding;
      change(({ checksOff }) => ({ checksOff: [...new Set([...checksOff, check])] }));
      showToast({
        text: t("mergeRequests.review.silencedCheck", { check: t(`mergeRequests.review.check.${check}`) }),
        action: {
          label: t("undo.undo"),
          run: () => change(({ checksOff }) => ({ checksOff: checksOff.filter((id) => id !== check) })),
        },
      });
      return;
    }
    const rule = /[a-z]/i.test(finding.rule ?? "") ? `${finding.rule}: ` : "";
    const about = finding.comment.replace(/\s+/g, " ").trim().slice(0, silencedLength);
    const line = t("mergeRequests.review.silenceLine", { text: `${rule}${about}` });
    change(({ rules }) => ({ rules: silence(rules, line) }));
    mark(row, { skipped: true });
    showToast({
      text: t("mergeRequests.review.silencedRule"),
      action: {
        label: t("undo.undo"),
        run: () => {
          change(({ rules }) => ({ rules: unsilence(rules, line) }));
          mark(row, { skipped: false });
        },
      },
    });
  };
  const start = async ({ id, parts, files }: Prepared) => {
    if (id === null || !request) return;
    const known = new Set(files.map(({ path }) => path));
    const before = (run ? findingsOf(run) : []).filter(({ path }) => path === null || known.has(path));
    const marked = marksFor(key).map(({ finding }) => finding);
    const places = [...before, ...marked].map(({ path, line, code }) => ({ path: path ?? "", line, code }));
    const same = () => places.map(({ line }) => line);
    const lines = places.length ? await reviewApi.locate({ id, places }).catch(same) : [];
    const moved = new Map(marked.map((finding, index) => [finding.id, lines[before.length + index]]));
    changeMarks(key, (current) =>
      current.map((item) => {
        const line = moved.get(item.finding.id) ?? item.finding.line;
        return line === item.finding.line ? item : { ...item, finding: { ...item.finding, line } };
      }),
    );
    const plan = { id, head: request.head, ai: request.ai, setup: setupOf(request.ai, request.rules) };
    const old = moveLines(before, lines, request.head);
    reviewRuns.start(key, { ...plan, parts: parts.map((part) => part.files) }, old, onEnd);
  };
  return {
    report: checks?.report ?? null,
    error: checks?.error ?? null,
    retry: () => setAttempt((current) => current + 1),
    rows,
    gone: goneOf(findings, marks),
    mark,
    forget: ({ finding }: Mark) => changeMarks(key, (current) => current.filter((item) => item.finding !== finding)),
    silence: silenceRow,
    head,
    review,
    change,
    sets: setsFor(sets, settings, mine),
    ai,
    run,
    request,
    setup: request && setupOf(request.ai, request.rules),
    start,
    again: () => reviewRuns.again(key, onEnd),
    stop: () => reviewRuns.stop(key),
  };
}
