import { test } from "node:test";
import assert from "node:assert/strict";
import { checkIds, countByLevel, machineFindings } from "./findings.ts";

const at = (check, path, line, code = "x") => ({ check, path, line, code });
const report = (values = {}) => ({ files: 3, findings: [], commits: [], unread: [], ...values });

test("findings keep the order of the request and commits form one finding at the end", () => {
  const commits = [
    { id: "a".repeat(40), title: "update code" },
    { id: "b".repeat(40), title: "wip" },
  ];
  const found = machineFindings(
    report({ findings: [at("any", "src/a.ts", 12), at("secret", "src/b.ts", 2, "key: [masked]")], commits }),
    [],
  );
  assert.deepEqual(
    found.map(({ check, level, path, line }) => [check, level, path, line]),
    [
      ["any", "must", "src/a.ts", 12],
      ["secret", "must", "src/b.ts", 2],
      ["commits", "should", null, null],
    ],
  );
  assert.deepEqual(found[2].commits, commits);
  assert.ok(found.every(({ source }) => source === "machine"));
});

test("two problems on one line are two findings with their own id, the same on every read", () => {
  const read = () => machineFindings(report({ findings: [at("any", "a.ts", 1), at("console", "a.ts", 1)] }), []);
  const ids = read().map(({ id }) => id);
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual(
    read().map(({ id }) => id),
    ids,
  );
});

test("a check that is off reports nothing, and one this version does not know is left out", () => {
  const all = report({
    findings: [at("any", "a.ts", 1), at("console", "a.ts", 2), at("later", "a.ts", 3)],
    commits: [{ id: "a", title: "wip" }],
  });
  assert.deepEqual(
    machineFindings(all, ["any", "commits"]).map(({ check }) => check),
    ["console"],
  );
  assert.deepEqual(machineFindings(all, checkIds), []);
});

test("counts per level add up", () => {
  const found = machineFindings(
    report({ findings: [at("any", "a.ts", 1), at("axios", "a.tsx", 2)], commits: [{ id: "a", title: "wip" }] }),
    [],
  );
  assert.deepEqual(countByLevel(found), { all: 3, must: 2, should: 1, hint: 0 });
});
