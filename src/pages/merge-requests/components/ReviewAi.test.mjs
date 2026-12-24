import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const load = (path) => server.ssrLoadModule(path);
const { I18nProvider } = await load("/src/core/i18n/i18n.tsx");
const { HostScope } = await load("/src/core/hosting/wording.tsx");
const { default: ReviewAi } = await load("/src/pages/merge-requests/components/ReviewAi.tsx");
const { default: ReviewRules } = await load("/src/pages/merge-requests/components/ReviewRules.tsx");
const { default: PreparedReview } = await load("/src/pages/merge-requests/components/PreparedReview.tsx");
const { default: ReviewSettings } = await load("/src/pages/merge-requests/components/ReviewSettings.tsx");
const { default: FindingRow } = await load("/src/pages/merge-requests/components/FindingRow.tsx");
const { applyEvent, begin } = await load("/src/pages/merge-requests/utils/review-runs.ts");

const noop = () => {};
const render = (component, props, language = "en") =>
  renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(HostScope, { wording: "gitlab" }, createElement(component, props)),
    ),
  );
const plain = (markup) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
const buttons = (markup) => [...markup.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, text]) => plain(text).trim());

const ai = { provider: "claude", model: "sonnet", reasoning: "low" };
const plan = (parts) => ({ id: "plan", head: "abcdef1234", ai, setup: "s", parts });
const finding = (values = {}) => ({
  path: "a.ts",
  line: 3,
  code: "let a;",
  set: "Team",
  rule: "R1",
  level: "must",
  comment: "Use a type.",
  ...values,
});
const ended = (run) => ({ ...run, running: false });
const panel = (values = {}) =>
  render(ReviewAi, {
    on: true,
    ai,
    ready: true,
    run: null,
    head: "abcdef1234",
    setup: "s",
    onTurnOn: noop,
    onSettings: noop,
    onReview: noop,
    onAgain: noop,
    onStop: noop,
    ...values,
  });

test("a project starts with AI off and offers nothing that sends code", () => {
  const markup = panel({ on: false });
  assert.deepEqual(buttons(markup), ["Turn on AI for this project"]);
  assert.match(plain(markup), /AI is off for this project/);
});

test("with only Codex to choose from the panel says why and leads to the settings", () => {
  const markup = panel({ ai: null });
  assert.match(plain(markup), /Codex/);
  assert.deepEqual(buttons(markup), ["Choose an AI…"]);
});

test("a ready panel names the AI and opens the preview", () => {
  const markup = panel();
  assert.match(plain(markup), /Claude Code, sonnet, low/);
  assert.deepEqual(buttons(markup), ["Review with AI…", "Change AI…"]);
});

test("a running review shows its progress and only a way to stop it", () => {
  const run = applyEvent(begin(plan([["a.ts"], ["b.ts"], ["c.ts"]])), { kind: "done", part: 0, rejected: [] });
  const markup = panel({ run });
  assert.match(plain(markup), /1 of 3 parts/);
  assert.deepEqual(buttons(markup), ["Stop"]);
  assert.match(markup, /role="status"/);
  assert.match(plain(panel({ run: { ...run, stopped: true } })), /Stopping/);
});

test("a clean result is only said when every part was read", () => {
  const done = applyEvent(begin(plan([["a.ts"]])), { kind: "done", part: 0, rejected: [] });
  assert.match(plain(panel({ run: ended(done) })), /found no problems/);
  const rejected = applyEvent(begin(plan([["a.ts"]])), {
    kind: "done",
    part: 0,
    rejected: [{ reason: "file", text: "x" }],
  });
  assert.doesNotMatch(plain(panel({ run: ended(rejected) })), /found no problems/);
  const failed = applyEvent(done, { kind: "failed", part: 0, reason: "Usage limit reached", rejected: [] });
  const markup = panel({ run: ended(failed) });
  assert.doesNotMatch(plain(markup), /found no problems/);
  assert.match(plain(markup), /Usage limit reached/);
  assert.match(plain(markup), /a\.ts/);
  assert.ok(buttons(markup).includes("Run the failed parts again"));
});

test("a stopped review says how far it came and can go on", () => {
  const run = applyEvent(begin(plan([["a.ts"], ["b.ts"]])), { kind: "done", part: 0, rejected: [] });
  const markup = panel({ run: { ...ended(run), stopped: true } });
  assert.match(plain(markup), /Stopped\. 1 of 2 parts/);
  assert.ok(buttons(markup).includes("Continue"));
  assert.doesNotMatch(plain(markup), /found no problems/);
});

test("results of older code are marked as such", () => {
  const run = ended(applyEvent(begin(plan([["a.ts"]])), { kind: "done", part: 0, rejected: [] }));
  assert.match(plain(panel({ run, head: "ffff" })), /older version \(abcdef12\)/);
  assert.doesNotMatch(plain(panel({ run })), /older version/);
});

test("a saved result says when it ran, whether the setup changed, and cannot go on with lost parts", () => {
  const failed = { kind: "failed", part: 0, reason: "limit", rejected: [] };
  const run = { ...ended(applyEvent(begin(plan([["a.ts"]])), failed)), at: Date.now() - 3_600_000 };
  assert.match(plain(panel({ run })), /1 hour ago/);
  assert.doesNotMatch(plain(panel({ run })), /changed after this review/);
  assert.match(plain(panel({ run, setup: "other" })), /The AI or the rules changed after this review/);
  assert.ok(buttons(panel({ run })).includes("Run the failed parts again"));
  assert.deepEqual(buttons(panel({ run: { ...run, id: "" } })), ["Review again…", "Change AI…"]);
});

test("an AI finding shows its rule and its text without running any markup", () => {
  const row = (values, rest) => {
    const found = { id: "ai:0:0", source: "ai", head: "h", ...finding(values) };
    return render(FindingRow, {
      row: { finding: found, text: found.comment, edited: false, state: "open", talked: false, old: false, ...rest },
      picked: false,
      reviewedAgain: false,
      onPick: noop,
      onShowCode: noop,
      onMark: noop,
      onSilence: noop,
    });
  };
  const markup = row({ comment: "Use `Order`. <img src=x onerror=run()>" });
  assert.match(plain(markup), /a\.ts:3 Must fix AI: R1, Team/);
  assert.match(markup, /<code>Order<\/code>/);
  assert.doesNotMatch(markup, /<img/);
  assert.deepEqual(buttons(markup), ["Edit", "Show in code", "Skip", "Do not report this again"]);
  const general = row({ line: null, rule: null, set: "" });
  assert.match(plain(general), /a\.ts Must fix AI /);
  assert.ok(!buttons(general).includes("Show in code"));
  assert.ok(!buttons(row({}, { old: true })).includes("Show in code"));
  assert.ok(buttons(row({}, { edited: true })).includes("Use the original text"));
});

const file = (path, values = {}) => ({ path, status: "modified", size: 1200, masked: 0, held: null, ...values });
const prepared = (values = {}) => ({
  id: "plan",
  files: [file("src/a.ts", { masked: 2 }), file("src/b.ts", { held: "excluded" }), file(".env", { held: "env" })],
  parts: [{ files: ["src/a.ts"], rules: 300, size: 4000 }],
  rules: [
    { id: "1", name: "Team", used: true, error: null },
    { id: "2", name: "Styles", used: false, error: null },
  ],
  problem: null,
  ...values,
});
const preview = (value, values = {}) =>
  render(PreparedReview, { prepared: value, ai, excluded: ["src/b.ts"], onExclude: noop, ...values });

test("the preview names where the code goes, how much, and what stays", () => {
  const markup = preview(prepared());
  const text = plain(markup);
  assert.match(text, /Anthropic/);
  assert.match(text, /1 file, 4,000 characters/);
  assert.match(text, /2 values that look like keys were masked/);
  assert.match(text, /src\/a\.ts/);
  assert.match(text, /\.env Environment file/);
  assert.equal(markup.match(/type="checkbox"/g).length, 2);
  assert.equal(markup.match(/checked=""/g).length, 1);
  assert.match(text, /Styles No file it applies to/);
  assert.match(text, /exact text/i);
  assert.doesNotMatch(text, /in \d+ parts/);
  const [part] = prepared().parts;
  assert.match(plain(preview(prepared({ parts: [part, part] }))), /1 file, 8,000 characters, in 2 parts\. /);
});

test("each problem is explained and an unreadable rule set is named", () => {
  const without = { id: null };
  assert.match(plain(preview(prepared({ ...without, problem: "noFiles", parts: [] }))), /Choose at least one file/);
  assert.match(plain(preview(prepared({ ...without, problem: "tooManyParts" }))), /at most 12 parts/);
  assert.match(plain(preview(prepared({ ...without, problem: "rulesTooLong" }))), /100,000 characters/);
  const error = '{"key":"review.error.ruleMissing","params":{"name":"RULES.md"}}';
  const rules = [{ id: "1", name: "Team", used: false, error }];
  const text = plain(preview(prepared({ ...without, problem: "rulesUnread", rules })));
  assert.match(text, /Team/);
  assert.match(text, /RULES\.md/);
});

const set = (id, scope, values = {}) => ({
  id,
  name: `Set ${id}`,
  source: { kind: "file", path: `/rules/${id}.md` },
  scope,
  files: "",
  ...values,
});
const review = { checksOff: ["any"], ai: true, rulesOff: ["2"], rules: "No inline styles." };

test("the rules of a project list its checks, its sets and its own typed rules", () => {
  const props = {
    review,
    sets: [set("1", { kind: "all" }), set("2", { kind: "all" }, { files: "*.css" })],
    onChange: noop,
    onSettings: noop,
  };
  const markup = render(ReviewRules, props);
  const text = plain(markup);
  assert.match(text, /Rules: 5 of 6 machine checks, 2 rule sets for AI/);
  assert.match(text, /Set 1/);
  assert.match(text, /\*\.css/);
  assert.match(markup, /No inline styles\./);
  assert.equal(markup.match(/checked=""/g).length, 5 + 1 + 1);
  const off = render(ReviewRules, { ...props, review: { ...review, ai: false } });
  assert.doesNotMatch(plain(off), /Set 1|rule sets for AI/);
  assert.match(plain(off), /Allow sending the code of this project to AI/);
});

test("the settings list every rule set with its source and where it applies", () => {
  const props = {
    sets: [
      set("1", { kind: "all" }),
      set("2", { kind: "group", group: "shop" }, { source: { kind: "text", text: "a\nb" } }),
      set("3", { kind: "project", project: "https://git.example/|acme/shop" }),
      set("4", { kind: "group", group: "gone" }),
    ],
    onSets: noop,
    ai,
    onAi: noop,
    groups: [{ id: "shop", name: "Shop", paths: [] }],
    projects: [{ key: "https://git.example/|acme/shop", name: "acme/shop" }],
    saved: { count: 2, size: 40_960, clear: noop },
  };
  const text = plain(render(ReviewSettings, props));
  assert.match(text, /Set 1 \/rules\/1\.md All projects/);
  assert.match(text, /Set 2 Typed, 2 rules Group: Shop/);
  assert.match(text, /Set 3 \/rules\/3\.md Project: acme\/shop/);
  assert.match(text, /Set 4 \/rules\/4\.md A group that no longer exists/);
  assert.match(plain(render(ReviewSettings, { ...props, sets: [] })), /No rule sets yet/);
  assert.match(text, /Results of 2 requests are kept on this device, 40 KB/);
  assert.ok(buttons(render(ReviewSettings, props)).includes("Delete results…"));
  const nothing = render(ReviewSettings, { ...props, saved: { count: 0, size: 0, clear: noop } });
  assert.match(plain(nothing), /No results are kept/);
  assert.ok(!buttons(nothing).includes("Delete results…"));
  const codex = render(ReviewSettings, { ...props, ai: null });
  assert.match(codex, /<option[^>]*disabled=""[^>]*>Codex/);
  assert.match(plain(codex), /Codex can read other files/);
});
