import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arrivedIn,
  bodyOf,
  canPick,
  canSend,
  generalBody,
  goneOf,
  moveLines,
  placeOf,
  rowsOf,
  same,
  withMark,
} from "./review-rows.ts";

const machine = (check, line, code = "let a: any;", path = "a.ts") => ({
  id: `machine:${check}:${path}:${line}`,
  source: "machine",
  level: "must",
  check,
  path,
  line,
  code,
  commits: [],
});
const ai = (values = {}) => ({
  id: "ai:1",
  source: "ai",
  level: "must",
  path: "a.ts",
  line: 10,
  code: "let a;",
  set: "Team",
  rule: "R1",
  comment: "Use a type.",
  head: "new",
  ...values,
});
const say = (finding) => (finding.source === "ai" ? finding.comment : `About ${finding.check}`);
const position = (values = {}) => ({
  position_type: "text",
  head_sha: "new",
  old_path: "a.ts",
  new_path: "a.ts",
  old_line: null,
  new_line: 10,
  ...values,
});
const thread = (username, body, place) => ({
  id: body,
  notes: [
    {
      id: 1,
      body,
      author: { name: username, username },
      system: false,
      resolvable: true,
      resolved: false,
      position: place,
    },
  ],
});
const rows = (findings, values = {}) =>
  rowsOf({ findings, marks: [], say, head: "new", discussions: [], username: "me", ...values });
const states = (list) => list.map(({ state }) => state);

test("two findings are the same by their code, or by their rule within three lines", () => {
  assert.equal(same(ai(), ai({ id: "ai:2", line: 90, comment: "Other words" })), true);
  assert.equal(same(ai(), ai({ rule: null, set: "" })), true);
  assert.equal(same(ai(), ai({ rule: "R2" })), false);
  assert.equal(same(ai(), ai({ set: "Other" })), false);
  assert.equal(same(ai(), ai({ code: "let b;", line: 13 })), true);
  assert.equal(same(ai(), ai({ code: "let b;", line: 14 })), false);
  assert.equal(same(ai({ rule: null }), ai({ rule: null, code: "let b;" })), false);
  assert.equal(same(ai(), ai({ path: "b.ts" })), false);
  assert.equal(same(ai({ rule: null }), machine("any", 10, "let a;")), false);
  assert.equal(same(ai({ code: "", line: null }), ai({ code: "", line: null })), false);
});

test("a mark belongs to one finding, the nearest one", () => {
  const findings = [
    machine("console", 10, "log(a);"),
    machine("console", 11, "log(a);"),
    machine("console", 40, "log(a);"),
  ];
  const marks = withMark([], findings, findings[1], { skipped: true });
  assert.deepEqual(states(rows(findings, { marks })), ["open", "skipped", "open"]);
  const moved = [machine("console", 20, "log(a);"), machine("console", 41, "log(a);")];
  assert.deepEqual(states(rows(moved, { marks })), ["skipped", "open"]);
});

test("changing a mark again keeps one mark, and undoing everything removes it", () => {
  const findings = [ai()];
  let marks = withMark([], findings, findings[0], { text: "Please add a type." });
  marks = withMark(marks, findings, findings[0], { skipped: true });
  assert.equal(marks.length, 1);
  assert.deepEqual([marks[0].text, marks[0].skipped], ["Please add a type.", true]);
  marks = withMark(marks, findings, findings[0], { skipped: false, text: null });
  assert.deepEqual(marks, []);
});

test("the text to send carries a rule with letters, the file without a line, and the commits", () => {
  assert.equal(bodyOf(ai(), "Use a type."), "Use a type. (R1)");
  assert.equal(bodyOf(ai({ rule: "3" }), "Use a type."), "Use a type.");
  assert.equal(bodyOf(ai({ rule: null, line: null }), "Use a type."), "`a.ts`: Use a type.");
  const commits = [{ id: "abcdef1234567", title: "wip `x` @all" }];
  const text = bodyOf({ ...machine("commits", null, "", null), commits }, "1 commit.");
  assert.equal(text, "1 commit.\n\n- abcdef12 `wip 'x' @all`");
  const [row] = rows([ai()], { marks: withMark([], [ai()], ai(), { text: "Mine" }) });
  assert.deepEqual([row.text, row.edited], ["Mine", true]);
});

test("sent is read from the server: same line, same text, my name", () => {
  const findings = [machine("console", 10), machine("console", 30)];
  const sent = (...threads) => states(rows(findings, { discussions: threads }));
  assert.deepEqual(sent(thread("me", "About console", position())), ["sent", "open"]);
  assert.deepEqual(sent(thread("other", "About console", position())), ["open", "open"]);
  assert.deepEqual(sent(thread("me", "Something else", position())), ["open", "open"]);
  assert.deepEqual(sent(thread("me", "About console", position({ head_sha: "old" }))), ["open", "open"]);
  const general = ai({ line: null });
  assert.deepEqual(states(rows([general], { discussions: [thread("me", "`a.ts`: Use a type. (R1)", null)] })), [
    "sent",
  ]);
});

test("an unclear send becomes sent once the server shows it", () => {
  const findings = [machine("console", 10)];
  const marks = withMark([], findings, findings[0], { sent: "unsure" });
  assert.deepEqual(states(rows(findings, { marks })), ["unsure"]);
  assert.deepEqual(states(rows(findings, { marks, discussions: [thread("me", "About console", position())] })), [
    "sent",
  ]);
});

test("only an open finding of this version on a line without a thread is picked by the button", () => {
  const [open, talked, old] = rows([ai({ line: 5 }), ai({ code: "b" }), ai({ code: "c", line: 50, head: "old" })], {
    discussions: [thread("other", "Why?", position())],
  });
  assert.deepEqual([open, talked, old].map(canPick), [true, false, false]);
  assert.deepEqual([open.talked, talked.talked, old.old], [false, true, true]);
  const findings = [ai()];
  const [skipped] = rows(findings, { marks: withMark([], findings, findings[0], { skipped: true }) });
  assert.equal(canPick(skipped), false);
});

test("a text I changed is not lost when the finding is not reported any more", () => {
  const findings = [ai(), ai({ id: "ai:2", code: "other", line: 80 })];
  let marks = withMark([], findings, findings[0], { text: "Mine" });
  marks = withMark(marks, findings, findings[1], { skipped: true });
  assert.deepEqual(goneOf(findings, marks), []);
  assert.deepEqual(
    goneOf([], marks).map(({ text }) => text),
    ["Mine"],
  );
});

test("a place is the file with its line, the file alone, or nothing", () => {
  assert.equal(placeOf(ai()), "a.ts:10");
  assert.equal(placeOf(ai({ line: null })), "a.ts");
  assert.equal(placeOf(ai({ path: null, line: null })), null);
});

test("a comment that went to the general thread with its line counts as sent", () => {
  const body = generalBody(ai(), bodyOf(ai(), "Use a type."));
  assert.equal(body, "`a.ts:10`: Use a type. (R1)");
  assert.deepEqual(states(rows([ai()], { discussions: [thread("me", body, null)] })), ["sent"]);
  assert.deepEqual(states(rows([ai()], { discussions: [thread("other", body, null)] })), ["open"]);
  assert.equal(generalBody(ai({ line: null }), "`a.ts`: Split it."), "`a.ts`: Split it.");
});

test("only an open finding of this version can be sent, and one that may have arrived needs a decision first", () => {
  const row = (values) => ({ state: "open", old: false, talked: false, ...values });
  assert.equal(canSend(row()), true);
  assert.equal(canSend(row({ talked: true })), true);
  for (const values of [{ old: true }, { state: "unsure" }, { state: "sent" }, { state: "skipped" }])
    assert.equal(canSend(row(values)), false, JSON.stringify(values));
});

test("findings of older code move to their new line, those of the same code stay", () => {
  const list = [ai(), ai({ head: "old" }), ai({ head: "old", line: 30 })];
  assert.deepEqual(
    moveLines(list, [99, 12, null], "new").map(({ line }) => line),
    [10, 12, null],
  );
});

test("a finding that was read again still changes its own mark instead of adding a second one", () => {
  const read = () => [machine("any", 10), { ...machine("commits", null, "", null), id: "machine:commits" }];
  const [, first] = read();
  let marks = withMark([], read(), first, { sent: "unsure" });
  marks = withMark(marks, read(), first, { sent: "unsure" });
  assert.equal(marks.length, 1);
  assert.deepEqual(withMark(marks, read(), first, { sent: "no" }), []);
  assert.deepEqual(withMark(marks, [], first, { sent: "no" }), []);
});

test("an unclear comment that the server shows is remembered as sent, also for the next version", () => {
  const findings = [ai(), ai({ id: "ai:2", line: 40, code: "let z;" })];
  let marks = withMark([], findings, findings[0], { sent: "unsure" });
  marks = withMark(marks, findings, findings[1], { sent: "unsure" });
  const discussions = [thread("me", "Use a type. (R1)", position())];
  const settled = arrivedIn(marks, rows(findings, { marks, discussions }));
  assert.deepEqual(
    settled.map(({ sent }) => sent),
    ["yes", "unsure"],
  );
  assert.equal(arrivedIn(settled, rows(findings, { marks: settled, discussions })), settled);
  assert.deepEqual(states(rows(findings, { marks: settled, head: "newer" })), ["sent", "unsure"]);
});
