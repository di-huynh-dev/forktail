import test from "node:test";
import assert from "node:assert/strict";
import { ignoreStash, moveReminders, readReminders, snoozeStashes, staleStashes } from "./stale-stashes.ts";

const day = 86400;
const now = Date.UTC(2026, 11, 23) / 1000;
const stash = (id, days) => ({ id, createdAt: days === null ? undefined : now - days * day });
const ids = (stashes, options = {}) =>
  staleStashes(stashes, { days: 14, now: now * 1000, reminder: undefined, ...options }).map(({ id }) => id);

test("only stashes past the chosen age are listed, oldest first, and one without a date is left out", () => {
  const stashes = [stash("new", 1), stash("edge", 14), stash("old", 45), stash("unknown", null), stash("almost", 13.9)];
  assert.deepEqual(ids(stashes), ["old", "edge"]);
  assert.deepEqual(ids(stashes, { days: 30 }), ["old"]);
  assert.deepEqual(ids(stashes, { days: 0 }), []);
  assert.deepEqual(ids([stash("future", -3)]), []);
});

test("snoozing one repository for a week leaves the others alone, and ignoring holds for that stash only", () => {
  const stashes = [stash("a", 20), stash("b", 30)];
  let reminders = snoozeStashes({}, "/one", now * 1000);
  assert.deepEqual(ids(stashes, { reminder: reminders["/one"] }), []);
  assert.deepEqual(ids(stashes, { reminder: reminders["/two"] }), ["b", "a"]);
  assert.deepEqual(ids(stashes, { reminder: reminders["/one"], now: (now + 7 * day) * 1000 }), ["b", "a"]);
  reminders = ignoreStash(reminders, "/two", "b", ["a", "b"]);
  assert.deepEqual(ids(stashes, { reminder: reminders["/two"] }), ["a"]);
  assert.deepEqual(ids([stash("c", 40)], { reminder: reminders["/two"] }), ["c"]);
  reminders = ignoreStash(reminders, "/two", "c", ["c"]);
  assert.deepEqual(reminders["/two"].ignored, ["c"]);
});

test("damaged storage is ignored and a moved project keeps its choices", () => {
  assert.deepEqual(readReminders("["), {});
  assert.deepEqual(readReminders('{"/a":{"snoozedUntil":"x","ignored":[1,"s"]},"/b":3}'), { "/a": { ignored: ["s"] } });
  assert.deepEqual(moveReminders({ "/a/x/.git": { ignored: ["s"] } }, "/a/x", "/b"), { "/b/.git": { ignored: ["s"] } });
});
