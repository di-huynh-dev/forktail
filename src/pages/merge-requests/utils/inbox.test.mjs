import { test } from "node:test";
import assert from "node:assert/strict";
import { inboxEntries, mergeProjects, waitingFor } from "./inbox.ts";

const request = (iid, values = {}) => ({
  iid,
  title: `Request ${iid}`,
  author: { name: "Alice", username: "alice" },
  target_branch: "dev",
  source_branch: "feature/x",
  draft: false,
  created_at: `2026-12-${String(iid).padStart(2, "0")}T08:00:00Z`,
  ...values,
});
const project = (name, requests, values = {}) => ({
  path: `/work/${name}`,
  name,
  project: `acme/${name}`,
  username: "me",
  target: { path: `/work/${name}`, remote: "origin", instance: "https://gitlab.example/" },
  requests,
  error: null,
  ...values,
});
const mine = { author: { name: "Me", username: "me" } };
const ids = (entries) => entries.map(({ project, request }) => `${project.name}!${request.iid}`);

test("waiting for me leaves out drafts and my own requests, whoever the reviewer is", () => {
  const projects = [project("shop", [request(1), request(2, { draft: true }), request(3, mine)])];
  assert.deepEqual(ids(inboxEntries(projects, "waiting", {})), ["shop!1"]);
  assert.deepEqual(ids(inboxEntries(projects, "mine", {})), ["shop!3"]);
  assert.deepEqual(ids(inboxEntries(projects, "all", {})), ["shop!1", "shop!2", "shop!3"]);
});

test("mine depends on the account of each project", () => {
  const projects = [project("shop", [request(1)], { username: "alice" }), project("panel", [request(2)])];
  assert.deepEqual(ids(inboxEntries(projects, "mine", {})), ["shop!1"]);
  assert.deepEqual(ids(inboxEntries(projects, "waiting", {})), ["panel!2"]);
});

test("production comes first, then staging, then dev, and the oldest request leads each part", () => {
  const projects = [
    project("shop", [
      request(9),
      request(4, { target_branch: "feature/base" }),
      request(5, { target_branch: "staging" }),
    ]),
    project("panel", [request(8, { target_branch: "main" }), request(3), request(7, { target_branch: "master" })]),
  ];
  assert.deepEqual(ids(inboxEntries(projects, "all", {})), [
    "panel!7",
    "panel!8",
    "shop!5",
    "panel!3",
    "shop!9",
    "shop!4",
  ]);
});

test("the project profile decides which branch is production", () => {
  const projects = [project("shop", [request(1, { target_branch: "main" }), request(2, { target_branch: "live" })])];
  const profiles = { "/work/shop": { production: "live" } };
  assert.deepEqual(ids(inboxEntries(projects, "all", profiles)), ["shop!2", "shop!1"]);
});

test("projects that are still loading or failed add no rows", () => {
  assert.deepEqual(inboxEntries([project("shop", null, { error: { code: "network" } })], "all", {}), []);
});

test("two folders of the same GitLab project are listed once and keep what was already read", () => {
  const known = [project("shop", [request(1)])];
  const found = [project("shop", null), project("shop-copy", null, { project: "acme/shop" }), project("panel", null)];
  const merged = mergeProjects(known, found);
  assert.deepEqual(
    merged.map(({ name, requests }) => [name, requests?.length ?? null]),
    [
      ["shop", 1],
      ["panel", null],
    ],
  );
  assert.deepEqual(
    merged.map(({ clones }) => clones),
    [["/work/shop", "/work/shop-copy"], ["/work/panel"]],
  );
  const elsewhere = project("other", null, {
    project: "acme/shop",
    target: { path: "/work/other", remote: "origin", instance: "https://gitlab.other/" },
  });
  assert.equal(mergeProjects([], [project("shop", null), elsewhere]).length, 2);
});

test("a repository shows only the requests that wait for its staging or production branch", () => {
  const projects = [
    project("shop", [
      request(1),
      request(2, { target_branch: "staging" }),
      request(3, { target_branch: "main", draft: true }),
    ]),
    project("panel", [request(4)]),
  ];
  assert.deepEqual(waitingFor(projects, {}), {
    "/work/shop": [
      { iid: 2, title: "Request 2", stage: "staging", source: "feature/x", target: "staging" },
      { iid: 3, title: "Request 3", stage: "production", source: "feature/x", target: "main" },
    ],
  });
});

test("a branch of a fork is never taken for the branch of the same name in the project", () => {
  const own = request(2, { source_branch: "staging", target_branch: "main", source_project_id: 7 });
  const fork = request(3, { source_branch: "staging", target_branch: "main", source_project_id: 9 });
  const listed = [own, fork].map((item) => ({ ...item, target_project_id: 7 }));
  const found = waitingFor([project("shop", listed)], {});
  assert.deepEqual(
    found["/work/shop"].map(({ iid, source }) => [iid, source]),
    [
      [2, "staging"],
      [3, null],
    ],
  );
});

test("every clone of a project shows its waiting requests", () => {
  const release = request(2, { target_branch: "main" });
  const found = waitingFor([project("shop", [release], { clones: ["/work/shop", "/work/copy"] })], {});
  assert.deepEqual(Object.keys(found), ["/work/shop", "/work/copy"]);
});
