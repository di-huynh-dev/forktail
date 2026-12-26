import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const load = (path) => server.ssrLoadModule(path);
const { I18nProvider, catalogs } = await load("/src/core/i18n/i18n.tsx");
const { SecuritySummary } = await load("/src/pages/security/components/SecuritySummary.tsx");
const { SecuritySteps } = await load("/src/pages/security/components/SecuritySteps.tsx");
const { SecurityFindings } = await load("/src/pages/security/components/SecurityFindings.tsx");
const { SecurityCoverage } = await load("/src/pages/security/components/SecurityCoverage.tsx");
const { default: ScanDialog } = await load("/src/pages/security/components/ScanDialog.tsx");
const { default: DecisionDialog } = await load("/src/pages/security/components/DecisionDialog.tsx");
const { noFilter } = await load("/src/pages/security/utils/report.ts");

const noop = () => {};
const show = (component, props, language = "en") =>
  renderToStaticMarkup(createElement(I18nProvider, { initialLanguage: language }, createElement(component, props)));
const zero = { critical: 0, high: 0, medium: 0, low: 0, info: 0, unknown: 0 };
const row = (category, state, detail = null) => ({
  category,
  tool: state === "not_scanned" ? null : "Gitleaks",
  scope: "project",
  state,
  scope_state: null,
  data_freshness: null,
  detail,
  at: null,
  is_old: false,
});
const finding = (values = {}) => ({
  id: "f-1",
  category: "secrets",
  tool: "Gitleaks",
  severity: "high",
  rule: "api-key",
  title: "Synthetic <key>",
  package: null,
  installed: null,
  affected: null,
  fixes: [],
  advisories: [],
  use: "unknown",
  brought_in_by: null,
  place: "a.env:1",
  reference: null,
  is_open: true,
  status: "open",
  reason: null,
  expires_at: null,
  ...values,
});
const report = (values = {}) => ({
  summary: { secrets: zero, dependencies: null },
  coverage: [row("secrets", "checked"), row("dependencies", "not_scanned")],
  findings: [],
  steps: [],
  ...values,
});

test("no open issues never reads as a clean result while areas are unchecked", () => {
  const html = show(SecuritySummary, { report: report(), onPick: noop });
  assert.match(html, /No open issues in what was checked/);
  assert.match(html, /Not checked: Packages, Source code, Infrastructure, Containers\./);
  assert.match(html, /Packages<\/th>.*?aria-label="No"/);
  const vi = show(SecuritySummary, { report: report(), onPick: noop }, "vi");
  assert.match(vi, /Chưa kiểm tra: Package, Mã nguồn, Hạ tầng, Container\./);
});

test("counts lead to their issues", () => {
  const values = { summary: { secrets: { ...zero, high: 1 } }, findings: [finding()] };
  const html = show(SecuritySummary, { report: report(values), onPick: noop });
  assert.match(html, /1 open issue</);
  assert.match(html, /aria-label="Show 1 issue: Secrets, High"/);
});

test("the consent names what is sent and focuses Cancel", () => {
  const preview = {
    requests: [{ kind: "packages", tool: "yarn audit", names: 3 }],
    tools: ["yarn audit", "Gitleaks"],
    gaps: [
      { category: "source_security", tool: "Semgrep", detail: "semgrep is not installed on this computer" },
      { category: "container", tool: null, detail: "Not covered yet" },
    ],
  };
  const html = show(ScanDialog, { preview, onScan: noop, onClose: noop });
  assert.match(html, /yarn audit sends the names and versions of 3 packages to the npm registry/);
  assert.match(html, /Your source code stays on this computer/);
  assert.match(html, /data-autofocus="true">Cancel/);
  assert.match(html, /semgrep is not installed on this computer/);
  assert.doesNotMatch(html, /Not covered yet/);
  const vi = show(ScanDialog, { preview, onScan: noop, onClose: noop }, "vi");
  assert.match(vi, /semgrep chưa được cài trên máy này/);
  const empty = show(ScanDialog, { preview: { ...preview, requests: [], tools: [] }, onScan: noop, onClose: noop });
  assert.match(empty, /No check can run/);
  assert.doesNotMatch(empty, /Allow and scan/);
});

test("issues escape tool text and offer the fitting decision", () => {
  const list = (findings, filter = noFilter) =>
    show(SecurityFindings, {
      report: report({ findings }),
      filter,
      setFilter: noop,
      heading: { current: null },
      busy: false,
      onDecide: noop,
      onReopen: noop,
    });
  const open = list([finding()]);
  assert.match(open, /Synthetic &lt;key&gt;/);
  assert.match(open, /Set aside…/);
  const all = { ...noFilter, show: "all" };
  const accepted = { is_open: false, status: "accepted_risk", reason: "Synthetic", expires_at: "2026-07-01T00:00:00Z" };
  const aside = list([finding(accepted)], all);
  assert.match(aside, /Risk accepted/);
  assert.match(aside, /Reopen/);
  assert.match(aside, /Accepted until/);
  const ignored = list([finding({ is_open: false, status: "ignored_by_tool" })], all);
  assert.doesNotMatch(ignored, /Reopen|Set aside…/);
  assert.match(list([finding()], { ...noFilter, show: "set_aside" }), /0 issues/);
});

test("steps, coverage and decisions render in both languages without missing texts", () => {
  const step = {
    kind: "remove_secret",
    category: "secrets",
    severity: "high",
    dependency_use: "unknown",
    subject: "api-key",
    installed: null,
    brought_in_by: null,
    exposed_at: null,
    target: null,
    without_target: 0,
    advisories: [],
    places: ["a.env:1"],
    findings: ["f-1"],
  };
  for (const language of Object.keys(catalogs)) {
    const html = [
      show(SecuritySteps, { steps: [step], onPick: noop }, language),
      show(SecurityCoverage, { rows: [row("secrets", "failed", "Gitleaks could not be started")] }, language),
      show(DecisionDialog, { finding: finding(), onDecide: noop, onClose: noop }, language),
    ].join("");
    assert.doesNotMatch(html, /security\.[a-z]/i);
  }
});

test("every state the engine can report has a text", () => {
  const names = {
    severity: ["critical", "high", "medium", "low", "info", "unknown"],
    area: ["dependencies", "source_security", "secrets", "infrastructure", "container", "code_quality", "unknown"],
    state:
      "checked unconfirmed incomplete failed not_scanned nothing_to_check excluded not_evaluated outdated age_unknown".split(
        " ",
      ),
    status: ["open", "acknowledged", "accepted_risk", "false_positive", "verified_fixed", "ignored_by_tool"],
  };
  for (const [group, keys] of Object.entries(names))
    for (const key of keys)
      for (const catalog of Object.values(catalogs)) assert.ok(catalog[`security.${group}.${key}`]);
});
