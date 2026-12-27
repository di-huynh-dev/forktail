import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addProgress,
  advisoryUrl,
  areaCoverage,
  countInStep,
  coverageLabel,
  filterFindings,
  noFilter,
  openCount,
  splitDetail,
  stepNotes,
  stepTitle,
  uncheckedAreas,
} from "./report.ts";

const row = (category, state, values = {}) => ({
  category,
  tool: "tool",
  scope: "project",
  state,
  scope_state: null,
  data_freshness: null,
  detail: null,
  at: null,
  is_old: false,
  ...values,
});
const report = (coverage, summary = {}) => ({ coverage, summary, findings: [], steps: [] });
const finding = (id, values = {}) => ({
  id,
  category: "dependencies",
  severity: "low",
  title: id,
  package: null,
  rule: "rule",
  place: null,
  brought_in_by: null,
  advisories: [],
  is_open: true,
  ...values,
});
const step = (values) => ({
  kind: "update_package",
  dependency_use: "unknown",
  subject: "left",
  installed: "1.0.0",
  brought_in_by: null,
  exposed_at: null,
  target: null,
  without_target: 0,
  ...values,
});

test("an area is only checked when every part of it was", () => {
  const checked = row("secrets", "checked");
  assert.equal(areaCoverage(report([checked]), "secrets"), "checked");
  assert.equal(areaCoverage(report([checked, row("secrets", "failed")]), "secrets"), "incomplete");
  assert.equal(areaCoverage(report([row("secrets", "failed")]), "secrets"), "failed");
  assert.equal(areaCoverage(report([]), "secrets"), "not_scanned");
  assert.equal(areaCoverage(report([row("secrets", "nothing_to_check")]), "secrets"), "nothing_to_check");
  assert.equal(areaCoverage(report([row("secrets", "checked", { is_old: true })]), "secrets"), "outdated");
});

test("areas without any check are named", () => {
  const areas = uncheckedAreas(report([row("secrets", "checked"), row("dependencies", "not_scanned")]));
  assert.deepEqual(areas, ["dependencies", "source_security", "infrastructure", "container"]);
});

test("old or undated advisories do not count as a plain check", () => {
  assert.equal(coverageLabel(row("dependencies", "checked", { data_freshness: "current" })), "checked");
  assert.equal(coverageLabel(row("dependencies", "checked", { data_freshness: "stale" })), "outdated");
  assert.equal(coverageLabel(row("dependencies", "checked", { data_freshness: "unknown" })), "age_unknown");
  assert.equal(coverageLabel(row("dependencies", "failed", { data_freshness: "stale" })), "failed");
  assert.equal(coverageLabel(row("dependencies", "checked", { scope_state: "excluded" })), "excluded");
});

test("issues are filtered and the most severe come first", () => {
  const findings = [
    finding("a"),
    finding("b", { severity: "critical", package: "left" }),
    finding("c", { severity: "high", is_open: false }),
    finding("d", { category: "secrets", advisories: ["CVE-1"] }),
  ];
  const ids = (values) => filterFindings(findings, { ...noFilter, ...values }).map(({ id }) => id);
  assert.deepEqual(ids({}), ["b", "a", "d"]);
  assert.deepEqual(ids({ show: "set_aside" }), ["c"]);
  assert.deepEqual(ids({ show: "all", severity: "high" }), ["c"]);
  assert.deepEqual(ids({ category: "secrets" }), ["d"]);
  assert.deepEqual(ids({ query: " cve-1 " }), ["d"]);
  assert.deepEqual(ids({ step: ["a"] }), ["a"]);
  assert.deepEqual(ids({ step: [] }), []);
});

test("an issue that two tools report is listed and counted once", () => {
  const findings = [
    finding("a", { severity: "high", tool: "Doctor", review_key: "g-1", advisories: ["GHSA-1"], is_open: false }),
    finding("b", { severity: "medium", tool: "Scanner", review_key: "g-1", advisories: ["CVE-1"] }),
    finding("c", { tool: "Scanner", review_key: "c" }),
  ];
  const list = (values) =>
    filterFindings(findings, { ...noFilter, ...values }).map(({ id, also_reported_by }) => [id, also_reported_by]);
  assert.deepEqual(list({}), [
    ["b", ["Doctor"]],
    ["c", []],
  ]);
  assert.deepEqual(list({ show: "set_aside" }), []);
  assert.deepEqual(list({ query: "ghsa-1" }), [["b", ["Doctor"]]]);
  assert.deepEqual(list({ step: ["a"] }), [["b", ["Doctor"]]]);
  assert.deepEqual(list({ severity: "high" }), []);
  assert.equal(openCount({ findings }), 2);
  assert.equal(countInStep({ findings: ["a", "b", "c", "gone"] }, findings), 3);
});

test("a step says what to update to, or that no version is known", () => {
  const target = { version: "1.2.0", later_than: null, source: "reported_fix", is_major: true };
  assert.deepEqual(stepTitle(step({ target })), {
    key: "security.step.update",
    values: { subject: "left 1.0.0", version: "1.2.0" },
  });
  const later = { version: null, later_than: "1.1.9", source: "outside_affected_range", is_major: false };
  assert.equal(stepTitle(step({ target: later })).key, "security.step.updateLater");
  assert.equal(stepTitle(step({})).key, "security.step.replace");
  const keys = stepNotes(step({ target, dependency_use: "runtime", brought_in_by: "top", without_target: 2 }));
  assert.deepEqual(
    keys.map(({ key }) => key),
    ["security.use.runtime", "security.broughtInBy", "security.step.major", "security.step.withoutFix"],
  );
});

test("a tool that runs twice is finished one run at a time", () => {
  const events = [
    { kind: "started", tool: "a" },
    { kind: "started", tool: "a" },
    { kind: "finished", tool: "a" },
  ];
  assert.deepEqual(events.reduce(addProgress, []), [
    { tool: "a", done: true },
    { tool: "a", done: false },
  ]);
});

test("details keep file names whole and only GitHub advisories open", () => {
  assert.deepEqual(splitDetail("One was left out. A .config file"), ["One was left out", "A .config file"]);
  assert.equal(advisoryUrl("https://github.com/advisories/GHSA-1"), "https://github.com/advisories/GHSA-1");
  assert.equal(advisoryUrl("https://github.com.example/advisories"), null);
  assert.equal(advisoryUrl(null), null);
});
