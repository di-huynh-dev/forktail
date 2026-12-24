import { stageOf, type ProjectProfile } from "@/core/environments/project-profiles";
import { activeStatus, type Pipeline } from "@/core/gitlab/gitlab";
import type { HostProvider } from "@/core/hosting/hosting";
import type { MergeRequest, MergeRequestDetail } from "../types/merge-requests.types";
import { isOpen } from "./discussions";

const checking = ["checking", "unchecked", "preparing", "approvals_syncing", "cannot_be_merged_recheck"];
const refusals: Record<string, string> = {
  ...Object.fromEntries(checking.map((status) => [status, "checking"])),
  conflict: "conflicts",
  cannot_be_merged: "conflicts",
  draft_status: "draft",
  not_open: "closed",
  discussions_not_resolved: "discussions",
  not_approved: "approval",
  ci_must_pass: "pipeline",
  ci_still_running: "pipelineRunning",
  need_rebase: "rebase",
  requested_changes: "changesRequested",
};
const mergeable = ["mergeable", "can_be_merged"];

export const isChecking = ({ state, detailed_merge_status, merge_status }: MergeRequest) =>
  state === "opened" && checking.includes(detailed_merge_status ?? merge_status ?? "");

export const fromFork = ({
  source_project_id,
  target_project_id,
}: Pick<MergeRequest, "source_project_id" | "target_project_id">) => source_project_id !== target_project_id;

export function mergeBlock(request: MergeRequest, outdated: boolean): string | null {
  const block = (reason: string) => `mergeRequests.block.${reason}`;
  if (request.state === "merged") return block("merged");
  if (request.state !== "opened") return block("closed");
  if (outdated) return block("outdated");
  if (request.user?.can_merge === false) return block("rights");
  if (request.draft) return block("draft");
  if (request.has_conflicts) return block("conflicts");
  const status = request.detailed_merge_status ?? request.merge_status ?? "";
  if (!request.sha) return block("other");
  return mergeable.includes(status) ? null : block(refusals[status] ?? "other");
}

export function headPipeline({
  request,
  pipelines,
}: MergeRequestDetail): { pipeline: Pipeline; earlier: boolean } | null {
  const pipeline = pipelines?.[0];
  if (!pipeline) return null;
  const earlier = !!pipeline.sha && pipeline.sha !== request.sha && !pipeline.ref?.endsWith("/merge");
  return { pipeline, earlier };
}

export type MergeWarning = { key: string; count?: number };

export function mergeWarnings(detail: MergeRequestDetail): MergeWarning[] {
  const warnings: MergeWarning[] = [];
  const add = (reason: string, count?: number) =>
    warnings.push({ key: `mergeRequests.warning.${reason}`, ...(count === undefined ? {} : { count }) });
  const head = headPipeline(detail);
  if (head?.pipeline.status === "failed") add("pipelineFailed");
  else if (head && activeStatus(head.pipeline.status)) add("pipelineRunning");
  else if (head?.earlier) add("pipelineEarlier");
  else if (!head) add(detail.pipelines ? "pipelineMissing" : "pipelineUnreadable");
  if (detail.approvals?.changes_requested_by?.length) add("changesRequested");
  if (detail.approvals && !detail.approvals.approved_by.length) add("notApproved");
  const unresolved = detail.discussions.filter(isOpen).length;
  if (unresolved) add("unresolved", unresolved);
  return warnings;
}

export function approvalOf({ request, approvals }: MergeRequestDetail, username: string, provider: HostProvider) {
  const approved =
    approvals?.user_has_approved ?? !!approvals?.approved_by.some(({ user }) => user.username === username);
  const refusal = approved
    ? "pullRequests.alreadyApproved"
    : request.author?.username === username
      ? "pullRequests.ownRequest"
      : null;
  const reason = provider === "github" ? refusal : null;
  const shown =
    request.state === "opened" && !!approvals && (approved || !!reason || approvals.user_can_approve !== false);
  return { shown, approved, reason };
}

export type DeployEffect = { key: string; stage: "development" | "staging" | "production"; warning: boolean };

export function deployEffect(profile: ProjectProfile | null, branch: string): DeployEffect | null {
  const stage = stageOf(profile, branch);
  if (!stage) return null;
  const deploy = profile?.[`${stage}Deploy`];
  const effect = (kind: string, warning: boolean) => ({ key: `mergeRequests.deploy.${kind}`, stage, warning });
  if (deploy === "branch") return effect("now", stage !== "development");
  if (deploy === "tag") return effect("byTag", false);
  if (deploy === "manual") return effect("manual", false);
  return stage === "development" ? null : effect("maybe", true);
}
