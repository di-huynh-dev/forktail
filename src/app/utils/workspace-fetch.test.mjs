import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createTestServer } from "../../test/vite-server.mjs";
import { currentError, fetchSummary, fetchTargets, nothingToFetch } from "./workspace-fetch.ts";

const server = await createTestServer();
after(() => server.close());
const { translate } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");

const status = (path, values = {}) => ({ path, commonDir: `${path}/.git`, bare: false, problem: null, ...values });
const statuses = Object.fromEntries(
  [
    status("/w/shop"),
    status("/w/shop-review", { commonDir: "/w/shop/.git" }),
    status("/w/api"),
    status("/w/mirror", { bare: true }),
    status("/w/linked", { mirror: true, commonDir: "/w/mirror.git" }),
    status("/w/gone", { problem: "missing", commonDir: null }),
  ].map((entry) => [entry.path, entry]),
);
const free = () => false;
const targets = (paths, busy = free) => fetchTargets(paths, statuses, busy).map(({ path }) => path);

test("each repository is fetched once, also when several of its worktrees are listed", () => {
  assert.deepEqual(targets(["/w/shop", "/w/shop-review", "/w/api"]), ["/w/shop", "/w/api"]);
  const [shop] = fetchTargets(["/w/shop-review"], statuses, free);
  assert.equal(shop.path, "/w/shop-review");
  assert.deepEqual(shop.shared, ["/w/shop", "/w/shop-review"]);
});

test("a repository that cannot be read, is bare or busy is left out", () => {
  assert.deepEqual(targets(["/w/gone", "/w/mirror", "/w/api"]), ["/w/api"]);
  assert.deepEqual(
    targets(["/w/shop", "/w/shop-review", "/w/api"], (path) => path === "/w/shop"),
    ["/w/shop-review", "/w/api"],
  );
});

test("a worktree whose fetch would overwrite its own branches is left out", () => {
  assert.deepEqual(targets(["/w/linked", "/w/api"]), ["/w/api"]);
});

test("a failed fetch is forgotten once a newer one worked, wherever it was started", () => {
  const error = { text: "no network", at: 5000 };
  assert.equal(currentError(error, null), "no network");
  assert.equal(currentError(error, { at: 4, failed: false }), "no network");
  assert.equal(currentError(error, { at: 9, failed: true }), "no network");
  assert.equal(currentError(error, { at: 9, failed: false }), null);
  assert.equal(currentError(undefined, null), null);
});

test("a repository that was not read yet is fetched on its own", () => {
  assert.deepEqual(fetchTargets(["/w/new"], statuses, free), [{ path: "/w/new", key: "/w/new", shared: ["/w/new"] }]);
});

const t = (key, values) => translate("en", key, values);
const result = (name, error = null) => ({ name, error });

test("one message tells how many were fetched and names the ones that failed", () => {
  assert.deepEqual(fetchSummary([result("a"), result("b")], t), {
    error: false,
    text: "Fetch completed in 2 repositories",
  });
  assert.deepEqual(fetchSummary([result("a")], t), { error: false, text: "Fetch completed in 1 repository" });
  assert.deepEqual(fetchSummary([result("a"), result("b", "no network"), result("c", "no network")], t), {
    error: true,
    title: "Fetch failed in 2 repositories",
    text: "b, c",
  });
  const many = ["a", "b", "c", "d", "e"].map((name) => result(name, "no network"));
  assert.equal(fetchSummary(many, t).text, "a, b, c and 2 more");
});

test("a repository without remotes is neither fetched nor failed", () => {
  const local = result("notes", nothingToFetch);
  assert.deepEqual(fetchSummary([local, result("a")], t), { error: false, text: "Fetch completed in 1 repository" });
  assert.deepEqual(fetchSummary([local], t), {
    error: false,
    text: "No remotes configured. Add a remote to the repository before fetching.",
  });
});
