import { test } from "node:test";
import assert from "node:assert/strict";
import { outgoingOf, sendInOrder } from "./review-send.ts";

const items = ["a", "b", "c", "d", "e"].map((id) => ({ id, place: id, body: id, position: null }));
const yes = { sent: "yes", reason: null };

async function play(list, answer, stopped = () => false) {
  const calls = [];
  const states = {};
  const finished = await sendInOrder(
    list,
    async ({ id }) => {
      calls.push(id);
      return answer(id);
    },
    (id, state) => (states[id] = state),
    stopped,
  );
  return { calls, states, finished };
}

test("comments go one by one and stop at the first that fails", async () => {
  const no = { sent: "no", reason: "limit" };
  const { calls, states, finished } = await play(items, (id) => (id === "c" ? no : yes));
  assert.deepEqual(calls, ["a", "b", "c"]);
  assert.deepEqual(states, { a: { state: "sent" }, b: { state: "sent" }, c: { state: "failed", reason: "limit" } });
  assert.equal(finished, false);
});

test("an unclear answer stops too and is told apart from a failure", async () => {
  const { states, finished } = await play(items, (id) => (id === "b" ? { sent: "unsure", reason: "timeout" } : yes));
  assert.deepEqual(states.b, { state: "unsure", reason: "timeout" });
  assert.equal(states.c, undefined);
  assert.equal(finished, false);
});

test("stopping lets the comment on its way finish and sends no other", async () => {
  let sent = 0;
  const { calls, finished } = await play(
    items,
    () => (sent++, yes),
    () => sent === 2,
  );
  assert.deepEqual(calls, ["a", "b"]);
  assert.equal(finished, false);
});

test("everything sent is reported as finished", async () => {
  const { calls, finished } = await play(items, () => yes);
  assert.equal(calls.length, 5);
  assert.equal(finished, true);
});

test("a comment goes to its line, or names the line when the diff does not show it", () => {
  const refs = { base_sha: "b", start_sha: "s", head_sha: "h" };
  const patch = "@@ -1,2 +1,3 @@\n a\n+b\n c\n";
  const file = { path: "new.ts", originalPath: "old.ts", patch };
  const row = (line, path = "new.ts") => ({ finding: { id: `f${line}`, path, line }, text: " Fix it. " });
  const at = (line, old) => ({
    base_sha: "b",
    start_sha: "s",
    head_sha: "h",
    old_path: "old.ts",
    new_path: "new.ts",
    old_line: old,
    new_line: line,
  });
  assert.deepEqual(outgoingOf(row(2), file, refs, ""), {
    id: "f2",
    place: "new.ts:2",
    body: "Fix it.",
    position: at(2, null),
  });
  assert.deepEqual(outgoingOf(row(3), file, refs, "").position, at(3, 2));
  const outside = { id: "f90", place: "new.ts:90", body: "`new.ts:90`: Fix it.", position: null };
  assert.deepEqual(outgoingOf(row(90), file, refs, ""), outside);
  assert.deepEqual(outgoingOf(row(90), null, refs, ""), outside);
  assert.equal(outgoingOf(row(null), file, refs, "").body, "Fix it.");
  assert.equal(outgoingOf(row(null, null), null, refs, "Commit names").place, "Commit names");
});
