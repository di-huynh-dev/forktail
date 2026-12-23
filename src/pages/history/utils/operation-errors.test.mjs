import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const load = () => server.ssrLoadModule("/src/pages/history/utils/operation-errors.ts");
const coded = (key, params = {}) => `\u0001${JSON.stringify({ key, params })}\u0002`;

test("a merge stopped by local changes is recognized from the code the backend sends", async () => {
  const { mergeBlockedByLocalChanges } = await load();
  assert.equal(mergeBlockedByLocalChanges(coded("merge.error.dirtyWorkingTree")), true);
  assert.equal(mergeBlockedByLocalChanges(coded("merge.error.headChanged")), false);
  assert.equal(mergeBlockedByLocalChanges("Save or stash local changes before merging."), false);
  const source = readFileSync(new URL("../../../../src-tauri/src/sequencer.rs", import.meta.url), "utf8");
  assert.match(source, /app_error!\("merge\.error\.dirtyWorkingTree"\)/);
});

test("a failed operation shows Git's words only, since the title already says what failed", async () => {
  const { operationFailureDetail } = await load();
  assert.equal(operationFailureDetail(coded("merge.error.notCompleted", { detail: "fatal: hook" })), "fatal: hook");
  assert.equal(
    operationFailureDetail(coded("sequence.error.notCompleted", { operation: "Revert", detail: "fatal: hook" })),
    "fatal: hook",
  );
  const empty = coded("merge.error.notCompleted", { detail: "" });
  assert.equal(operationFailureDetail(empty), empty);
  const other = coded("merge.error.headChanged");
  assert.equal(operationFailureDetail(other), other);
  assert.equal(operationFailureDetail("plain text"), "plain text");
});
