import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { createHostQueue } from "./per-host.ts";

test("one host never has more running requests than the limit, other hosts do not wait for it", async () => {
  const queue = createHostQueue(2);
  const running = { slow: 0, fast: 0 };
  const most = { slow: 0, fast: 0 };
  const finished = [];
  const request = (host, name, delay) =>
    queue(host, async () => {
      running[host] += 1;
      most[host] = Math.max(most[host], running[host]);
      await wait(delay);
      running[host] -= 1;
      finished.push(name);
      return name;
    });
  const answers = await Promise.all([
    request("slow", "a", 40),
    request("slow", "b", 40),
    request("slow", "c", 40),
    request("fast", "d", 1),
  ]);
  assert.deepEqual(answers, ["a", "b", "c", "d"]);
  assert.deepEqual(most, { slow: 2, fast: 1 });
  assert.equal(finished[0], "d");
  assert.equal(finished.at(-1), "c");
});

test("a failed request frees its place and reaches its caller", async () => {
  const queue = createHostQueue(1);
  const failed = queue("host", async () => {
    throw new Error("offline");
  });
  const next = queue("host", async () => "answer");
  await assert.rejects(failed, /offline/);
  assert.equal(await next, "answer");
});
