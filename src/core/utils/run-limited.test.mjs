import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { runLimited } from "./run-limited.ts";

test("every item runs, with no more than the limit at the same time", async () => {
  let running = 0;
  let most = 0;
  const done = [];
  await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
    running += 1;
    most = Math.max(most, running);
    await wait(item % 2 ? 5 : 1);
    running -= 1;
    done.push(item);
  });
  assert.equal(most, 3);
  assert.deepEqual(done.sort(), [1, 2, 3, 4, 5, 6, 7]);
});

test("one failing item does not stop the others", async () => {
  const done = [];
  await runLimited(["a", "b", "c"], 1, async (item) => {
    if (item === "a") throw new Error("unavailable");
    done.push(item);
  });
  assert.deepEqual(done, ["b", "c"]);
});

test("an empty list finishes at once", async () => {
  await runLimited([], 4, async () => assert.fail("nothing to run"));
});
