import { test } from "node:test";
import assert from "node:assert/strict";
import { distinctSections, folderHints, networkNotice } from "./workspace-rows.ts";

const repository = (path) => ({ path, name: path.split(/[\\/]/).pop() });

test("two paths of the same folder are one row, two worktrees are two", () => {
  const sections = [
    { id: "a", name: "a", repositories: [repository("/w/shop"), repository("/w/review")] },
    { id: null, name: null, repositories: [repository("/link/shop")] },
  ];
  const statuses = {
    "/w/shop": { root: "/w/shop" },
    "/link/shop": { root: "/w/shop" },
    "/w/review": { root: "/w/review" },
  };
  assert.deepEqual(distinctSections(sections, statuses), [sections[0]]);
  assert.deepEqual(distinctSections(sections, {}), sections);
});

test("only repositories that share a name are told apart by their folder", () => {
  const hints = folderHints([
    repository("/clients/acme/shop"),
    repository("/clients/zeta/shop"),
    repository("/clients/zeta/api"),
    repository("C:\\work\\old\\api"),
  ]);
  assert.deepEqual(hints, {
    "/clients/acme/shop": "acme",
    "/clients/zeta/shop": "zeta",
    "/clients/zeta/api": "zeta",
    "C:\\work\\old\\api": "old",
  });
  assert.deepEqual(folderHints([repository("/w/shop"), repository("/w/api")]), {});
});

test("a problem of the whole server is told once, a problem of one project stays in its row", () => {
  assert.equal(
    networkNotice([null, undefined, "gitlab.error.network", "gitlab.error.network"]),
    "gitlab.error.network",
  );
  assert.equal(networkNotice(["github.error.gh_auth"]), "github.error.gh_auth");
  assert.equal(networkNotice(["gitlab.error.not_found", "gitlab.error.forbidden", null]), null);
  assert.equal(networkNotice([]), null);
});
