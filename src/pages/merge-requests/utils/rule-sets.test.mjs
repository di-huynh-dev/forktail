import { test } from "node:test";
import assert from "node:assert/strict";
import { readRuleSets, rulesFor, setsFor, setupOf, silence, unsilence } from "./rule-sets.ts";

const key = "https://git.example/|acme/shop";
const file = (id, scope, values = {}) => ({
  id,
  name: `Set ${id}`,
  source: { kind: "file", path: `/rules/${id}.md` },
  scope,
  files: "",
  ...values,
});
const project = file("p", { kind: "project", project: key });
const group = file("g", { kind: "group", group: "shop" });
const all = file("a", { kind: "all" }, { files: "*.tsx" });
const other = file("o", { kind: "project", project: "https://git.example/|acme/api" });
const review = { checksOff: [], ai: true, rulesOff: [], rules: "" };

test("a project gets the sets of every project, its groups and itself, from general to specific", () => {
  const sets = [project, other, group, all, file("x", { kind: "group", group: "api" })];
  assert.deepEqual(
    setsFor(sets, key, ["shop"]).map(({ id }) => id),
    ["a", "g", "p"],
  );
  assert.deepEqual(
    setsFor(sets, key, []).map(({ id }) => id),
    ["a", "p"],
  );
});

test("what is sent leaves out sets turned off here and ends with the typed rules of the project", () => {
  const sets = [project, group, all];
  assert.deepEqual(
    rulesFor(sets, key, ["shop"], { ...review, rulesOff: ["g"], rules: "  No inline styles.\n" }, "Here"),
    [
      { id: "a", name: "Set a", files: "*.tsx", source: { kind: "file", path: "/rules/a.md" } },
      { id: "p", name: "Set p", files: "", source: { kind: "file", path: "/rules/p.md" } },
      { id: "project", name: "Here", files: "", source: { kind: "text", text: "  No inline styles.\n" } },
    ],
  );
  assert.deepEqual(rulesFor([], key, [], { ...review, rules: " \n " }, "Here"), []);
});

test("saved sets that are damaged are dropped and the others stay", () => {
  const text = { id: "t", name: "Typed", source: { kind: "text", text: "a" }, scope: { kind: "all" }, files: "" };
  const saved = [
    all,
    null,
    7,
    { ...group, id: "a" },
    { ...project, id: "" },
    { ...project, name: " " },
    { ...project, source: { kind: "url", path: "x" } },
    { ...project, source: { kind: "file" } },
    { ...project, scope: { kind: "group" } },
    text,
    { ...project, files: 3 },
  ];
  assert.deepEqual(readRuleSets(JSON.stringify(saved)), [all, text, project]);
  for (const raw of [null, "", "{", "{}", "7"]) assert.deepEqual(readRuleSets(raw), [], String(raw));
});

test("a change of the AI or of a rule is noticed, and the rules are not stored for it", () => {
  const ai = { provider: "claude", model: "sonnet", reasoning: "low" };
  const rules = [{ id: "1", name: "Team", files: "", source: { kind: "text", text: "Secret rule" } }];
  const setup = setupOf(ai, rules);
  assert.equal(setupOf({ ...ai }, [...rules]), setup);
  assert.notEqual(setupOf({ ...ai, model: "opus" }, rules), setup);
  assert.notEqual(setupOf(ai, []), setup);
  assert.notEqual(setupOf(ai, [{ ...rules[0], source: { kind: "text", text: "Other rule" } }]), setup);
  assert.ok(setup.length < 20);
});

test("silencing adds one line once, and taking it back leaves the other rules as they are", () => {
  assert.equal(silence("", "Do not report: a"), "Do not report: a");
  assert.equal(silence("One.\n", "Do not report: a"), "One.\nDo not report: a");
  assert.equal(silence("Do not report: a\nOne.", "Do not report: a"), "Do not report: a\nOne.");
  assert.equal(unsilence("One.\nDo not report: a\nTwo.", "Do not report: a"), "One.\nTwo.");
  assert.equal(unsilence("Do not report: a", "Do not report: a"), "");
});
