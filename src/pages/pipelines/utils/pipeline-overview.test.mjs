import { test } from "node:test";
import assert from "node:assert/strict";
import {
  branchesToAsk,
  collectPipelines,
  gitHubPipelines,
  gitLabPipelines,
  newestByBranch,
  pipelineSummary,
  watchedBranches,
} from "./pipeline-overview.ts";

const day = 24 * 60 * 60_000;
const now = Date.parse("2026-12-23T09:00:00Z");
const ago = (time) => new Date(now - time).toISOString();
const pipeline = (id, ref, values = {}) => ({
  id,
  iid: id,
  name: null,
  status: "success",
  ref,
  sha: String(id).repeat(40).slice(0, 40),
  source: null,
  created_at: ago(day),
  web_url: `https://gitlab.example/acme/shop/-/pipelines/${id}`,
  duration: null,
  user: null,
  ...values,
});
const run = (id, ref, values = {}) => ({
  id,
  run_number: id,
  workflow_id: 1,
  workflow_name: "CI",
  workflow_path: null,
  title: null,
  status: "completed",
  conclusion: "success",
  ref,
  sha: String(id).repeat(40).slice(0, 40),
  event: "push",
  created_at: ago(day),
  updated_at: null,
  run_started_at: null,
  html_url: `https://github.com/acme/shop/actions/runs/${id}`,
  actor: null,
  ...values,
});
const shown = (items) => items.map(({ id, branch, status }) => `${id} ${branch} ${status}`);

test("the environment branches and the checked-out branch are watched, under their name on the server", () => {
  const usual = ["dev", "develop", "staging", "main", "master"];
  assert.deepEqual(watchedBranches(null, null, "origin"), usual);
  assert.deepEqual(watchedBranches(null, { branch: "fix", upstream: "origin/feature/fix" }, "origin"), [
    ...usual,
    "feature/fix",
  ]);
  assert.deepEqual(watchedBranches(null, { branch: "fix", upstream: "fork/other" }, "origin"), [...usual, "fix"]);
  assert.deepEqual(watchedBranches(null, { branch: "dev", upstream: "origin/dev" }, "origin"), usual);
  assert.deepEqual(watchedBranches({ production: "live", development: "next" }, null, "origin"), [
    "next",
    "staging",
    "live",
  ]);
});

test("only the newest pipeline of a branch counts, so a new success hides an old failure", () => {
  const page = [
    pipeline(9, "main"),
    pipeline(8, "refs/merge-requests/4/head", { status: "failed" }),
    pipeline(7, "main", { status: "failed" }),
    pipeline(6, "dev", { status: "failed" }),
    pipeline(5, "feature/other", { status: "failed" }),
  ];
  const newest = newestByBranch(gitLabPipelines(page), ["dev", "main"]);
  assert.deepEqual(shown(newest), ["6 dev failed", "9 main success"]);
});

test("a run again with a higher number wins, whatever the order of the answer", () => {
  const newest = newestByBranch(gitLabPipelines([pipeline(3, "dev"), pipeline(4, "dev", { status: "failed" })]), [
    "dev",
  ]);
  assert.deepEqual(shown(newest), ["4 dev failed"]);
});

test("on GitHub every workflow has its own newest run, and pull requests of others do not count", () => {
  const page = [
    run(9, "main", { event: "pull_request", conclusion: "failure" }),
    run(8, "main", { workflow_id: 2, workflow_name: "Pages", conclusion: "failure" }),
    run(7, "main"),
    run(6, "main", { conclusion: "failure" }),
    run(5, "main", { workflow_id: 2, workflow_name: "Pages" }),
  ];
  const newest = newestByBranch(gitHubPipelines(page), ["main"]);
  assert.deepEqual(shown(newest), ["8 main failed", "7 main success"]);
  assert.equal(newest[0].workflow, "Pages");
});

test("a failure of the last two weeks asks for attention, an older one is only told", () => {
  const recent = gitLabPipelines([
    pipeline(4, "dev", { status: "failed", created_at: ago(13 * day) }),
    pipeline(3, "main", { status: "failed", created_at: ago(90 * day) }),
  ]);
  const summary = pipelineSummary(recent, now);
  assert.deepEqual(shown(summary.failed), ["4 dev failed"]);
  const old = pipelineSummary(recent.slice(1), now);
  assert.deepEqual(old.failed, []);
  assert.equal(old.latest.id, 3);
  assert.equal(old.active, null);
});

test("a running pipeline is named next to the failures of other branches", () => {
  const summary = pipelineSummary(
    gitLabPipelines([
      pipeline(5, "dev", { status: "running", created_at: ago(1000) }),
      pipeline(4, "main", { status: "failed" }),
    ]),
    now,
  );
  assert.equal(summary.active.branch, "dev");
  assert.deepEqual(shown(summary.failed), ["4 main failed"]);
  assert.equal(summary.latest.id, 5);
});

test("a project without pipelines has no newest one", () => {
  assert.deepEqual(pipelineSummary([], now), { failed: [], active: null, latest: null });
});

test("a branch is asked for on its own only when the first page may have missed it", () => {
  const branches = ["dev", "main"];
  const list = (count, step) =>
    Array.from({ length: count }, (_, i) => pipeline(100 - i, "dev", { created_at: ago(i * step) }));
  assert.deepEqual(branchesToAsk(gitLabPipelines(list(30, day / 10)), branches, true, now), ["main"]);
  assert.deepEqual(branchesToAsk(gitLabPipelines(list(30, day / 10)), branches, false, now), []);
  assert.deepEqual(branchesToAsk(gitLabPipelines(list(30, day)), branches, true, now), []);
  assert.deepEqual(branchesToAsk([], branches, false, now), []);
  const runs = list(30, day / 10).map((item) => ({ ...gitLabPipelines([item])[0], workflow: "CI" }));
  assert.deepEqual(branchesToAsk(runs, branches, true, now), branches);
});

const item = (id, branch, age) => ({
  id,
  branch,
  workflow: null,
  status: "success",
  sha: "a".repeat(40),
  createdAt: now - age,
  url: "https://gitlab.example/x",
});

test("one request is enough when the first page covers the last two weeks", async () => {
  const asked = [];
  const found = await collectPipelines(
    async (reference) => {
      asked.push(reference);
      return { items: [item(2, "dev", day), item(1, "main", 20 * day)], more: true };
    },
    ["dev", "staging", "main"],
    now,
  );
  assert.deepEqual(asked, [""]);
  assert.deepEqual(
    found.map(({ id }) => id),
    [2, 1],
  );
});

test("a busy project is asked again for the branches its first page does not show", async () => {
  const asked = [];
  const found = await collectPipelines(
    async (reference) => {
      asked.push(reference);
      if (reference === "") return { items: [item(9, "feature/a", day), item(8, "dev", day)], more: true };
      return { items: reference === "main" ? [item(3, "main", 5 * day)] : [], more: false };
    },
    ["dev", "staging", "main"],
    now,
  );
  assert.deepEqual(asked, ["", "staging", "main"]);
  assert.deepEqual(
    found.map(({ id }) => id),
    [9, 8, 3],
  );
});
