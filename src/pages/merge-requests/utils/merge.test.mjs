import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const { approvalOf, mergeBlock, mergeWarnings, deployEffect, headPipeline } = await server.ssrLoadModule(
  "/src/pages/merge-requests/utils/merge.ts",
);

const request = (values = {}) => ({
  iid: 7,
  state: "opened",
  draft: false,
  has_conflicts: false,
  sha: "head",
  target_branch: "dev",
  merge_status: "can_be_merged",
  detailed_merge_status: "mergeable",
  user: { can_merge: true },
  ...values,
});
const block = (values, outdated = false) => mergeBlock(request(values), outdated)?.replace("mergeRequests.block.", "");

test("a request that GitLab can merge is not held back", () => {
  assert.equal(block({}), undefined);
  assert.equal(block({ detailed_merge_status: null, user: null }), undefined);
});

test("every reason that stops a merge is named", () => {
  assert.equal(block({ state: "merged" }), "merged");
  assert.equal(block({ state: "closed" }), "closed");
  assert.equal(block({}, true), "outdated");
  assert.equal(block({ user: { can_merge: false } }), "rights");
  assert.equal(block({ draft: true, detailed_merge_status: "draft_status" }), "draft");
  assert.equal(block({ has_conflicts: true }), "conflicts");
  assert.equal(block({ detailed_merge_status: "conflict" }), "conflicts");
  assert.equal(block({ detailed_merge_status: "checking" }), "checking");
  assert.equal(block({ detailed_merge_status: null, merge_status: "unchecked" }), "checking");
  assert.equal(block({ detailed_merge_status: null, merge_status: "cannot_be_merged" }), "conflicts");
  assert.equal(block({ detailed_merge_status: "discussions_not_resolved" }), "discussions");
  assert.equal(block({ detailed_merge_status: "not_approved" }), "approval");
  assert.equal(block({ detailed_merge_status: "ci_must_pass" }), "pipeline");
  assert.equal(block({ detailed_merge_status: "ci_still_running" }), "pipelineRunning");
  assert.equal(block({ detailed_merge_status: "need_rebase" }), "rebase");
  assert.equal(block({ detailed_merge_status: "requested_changes" }), "changesRequested");
  assert.equal(block({ detailed_merge_status: "something_new" }), "other");
  assert.equal(block({ sha: null }), "other");
});

const detail = (values = {}) => ({
  request: request(),
  commits: [],
  discussions: [],
  pipelines: [{ id: 1, status: "success", sha: "head", ref: "feature" }],
  approvals: { approved_by: [{ user: { name: "Bob", username: "bob" } }] },
  ...values,
});
const warnings = (values) => mergeWarnings(detail(values)).map(({ key }) => key.replace("mergeRequests.warning.", ""));

test("the confirmation warns about what GitLab would let through", () => {
  assert.deepEqual(warnings({}), []);
  assert.deepEqual(warnings({ pipelines: [{ status: "failed", sha: "head" }] }), ["pipelineFailed"]);
  assert.deepEqual(warnings({ pipelines: [{ status: "running", sha: "head" }] }), ["pipelineRunning"]);
  assert.deepEqual(warnings({ pipelines: [{ status: "success", sha: "older", ref: "feature" }] }), ["pipelineEarlier"]);
  assert.deepEqual(warnings({ pipelines: [] }), ["pipelineMissing"]);
  assert.deepEqual(warnings({ approvals: { approved_by: [] } }), ["notApproved"]);
  assert.deepEqual(warnings({ pipelines: null, approvals: null }), ["pipelineUnreadable"]);
  const asked = { ...detail().approvals, changes_requested_by: [{ user: { name: "Cat", username: "cat" } }] };
  assert.deepEqual(warnings({ approvals: asked }), ["changesRequested"]);
  const open = { id: "d", notes: [{ resolvable: true, resolved: false }] };
  assert.deepEqual(mergeWarnings(detail({ discussions: [open, open] })), [
    { key: "mergeRequests.warning.unresolved", count: 2 },
  ]);
});

test("a pipeline of the merged result belongs to the last commit", () => {
  const merged = { status: "success", sha: "other", ref: "refs/merge-requests/7/merge" };
  assert.deepEqual(headPipeline(detail({ pipelines: [merged] })), { pipeline: merged, earlier: false });
  assert.equal(headPipeline(detail({ pipelines: [] })), null);
});

test("the target branch says what a merge would deploy", () => {
  const effect = (profile, branch) => {
    const found = deployEffect(profile, branch);
    return found && [found.key.replace("mergeRequests.deploy.", ""), found.stage, found.warning];
  };
  assert.deepEqual(effect(null, "main"), ["maybe", "production", true]);
  assert.deepEqual(effect({ production: "live", productionDeploy: "branch" }, "live"), ["now", "production", true]);
  assert.deepEqual(effect({ productionDeploy: "tag" }, "main"), ["byTag", "production", false]);
  assert.deepEqual(effect({ stagingDeploy: "manual" }, "staging"), ["manual", "staging", false]);
  assert.deepEqual(effect({ developmentDeploy: "branch" }, "dev"), ["now", "development", false]);
  assert.equal(effect(null, "dev"), null);
  assert.equal(effect(null, "feature/x"), null);
});

test("GitLab lets a reviewer approve and take it back", () => {
  const approval = (approvals, author = "alice") =>
    approvalOf(detail({ request: request({ author: { username: author } }), approvals }), "me", "gitlab");
  assert.deepEqual(approval({ approved_by: [] }), { shown: true, approved: false, reason: null });
  assert.deepEqual(approval({ approved_by: [{ user: { username: "me" } }], user_can_approve: false }), {
    shown: true,
    approved: true,
    reason: null,
  });
  assert.equal(approval({ approved_by: [], user_can_approve: false }).shown, false);
  assert.equal(approval(null).shown, false);
});

test("GitHub says why its approval can't be given or taken back here", () => {
  const approval = (approvals, author = "alice", state = "opened") =>
    approvalOf(detail({ request: request({ state, author: { username: author } }), approvals }), "me", "github");
  const none = { approved_by: [], user_can_approve: true, user_has_approved: false };
  assert.deepEqual(approval(none), { shown: true, approved: false, reason: null });
  assert.deepEqual(approval({ ...none, user_can_approve: false }, "me"), {
    shown: true,
    approved: false,
    reason: "pullRequests.ownRequest",
  });
  assert.deepEqual(approval({ ...none, user_has_approved: true }), {
    shown: true,
    approved: true,
    reason: "pullRequests.alreadyApproved",
  });
  assert.equal(approval(none, "alice", "merged").shown, false);
});
