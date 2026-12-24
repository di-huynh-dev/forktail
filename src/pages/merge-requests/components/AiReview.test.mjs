import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
const { HostScope } = await server.ssrLoadModule("/src/core/hosting/wording.tsx");
const { default: AiReview } = await server.ssrLoadModule("/src/pages/merge-requests/components/AiReview.tsx");
const { default: ReviewRules } = await server.ssrLoadModule("/src/pages/merge-requests/components/ReviewRules.tsx");
const { default: SendFindings } = await server.ssrLoadModule("/src/pages/merge-requests/components/SendFindings.tsx");
const { machineFindings, checkIds } = await server.ssrLoadModule("/src/pages/merge-requests/utils/findings.ts");
const { rowsOf } = await server.ssrLoadModule("/src/pages/merge-requests/utils/review-rows.ts");

const noop = () => {};
const at = (check, path, line, code = "code") => ({ check, path, line, code });
const report = (values = {}) => ({ files: 9, findings: [], commits: [], unread: [], ...values });

const show = (component, props, { language = "en", wording = "gitlab" } = {}) =>
  renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(HostScope, { wording }, createElement(component, props)),
    ),
  );
const listed = (findings, values = {}) =>
  rowsOf({
    findings,
    marks: [],
    say: (finding) => finding.comment ?? "",
    head: "new",
    discussions: [],
    username: "me",
    ...values,
  });

function html(checks, { off = [], language, wording, ...values } = {}) {
  const props = {
    report: checks?.report ?? null,
    error: checks?.error ?? null,
    rows: checks?.report ? listed(machineFindings(checks.report, off)) : [],
    gone: [],
    lock: null,
    reviewedAgain: false,
    checksOn: off.length < checkIds.length,
    rules: createElement(ReviewRules, {
      review: { checksOff: off, ai: false, rulesOff: [], rules: "" },
      sets: [],
      onChange: noop,
      onSettings: noop,
    }),
    ai: null,
    onRetry: noop,
    onShowCode: noop,
    onMark: noop,
    onSilence: noop,
    onSend: noop,
    ...values,
  };
  return show(AiReview, props, { language, wording });
}
const plain = (markup) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

test("the first read shows a skeleton and no result", () => {
  const markup = html(null);
  assert.match(markup, /aria-label="Reading changes…"|Reading changes…/);
  assert.doesNotMatch(plain(markup), /No problems|findings/);
});

test("a failed read gives the reason and a way to try again, never an all-clear", () => {
  const markup = html({ error: "Error: fetch failed" });
  assert.match(markup, /role="alert"/);
  assert.match(plain(markup), /fetch failed/);
  assert.match(markup, /<button[^>]*>Retry<\/button>/);
  assert.doesNotMatch(plain(markup), /No problems|Error: /);
});

test("each finding has its place, level, check, code and a button that names the line", () => {
  const markup = html({
    report: report({ findings: [at("any", "src/a.ts", 12, "let rows: any;"), at("console", "src/b.ts", 3)] }),
  });
  const text = plain(markup);
  assert.match(text, /Machine: 2 findings/);
  assert.match(text, /src\/a\.ts:12/);
  assert.match(text, /Must fix/);
  assert.match(text, /let rows: any;/);
  assert.match(markup, /aria-label="Show in code: src\/a\.ts:12"/);
  assert.equal(markup.match(/<li class="review-finding"/g).length, 2);
});

test("one finding is counted in the singular", () => {
  assert.match(plain(html({ report: report({ findings: [at("any", "a.ts", 1)] }) })), /Machine: 1 finding\./);
});

test("code is shown as text, never as markup", () => {
  const markup = html({ report: report({ findings: [at("any", "a.tsx", 1, '<img src=x onerror="run()">')] }) });
  assert.doesNotMatch(markup, /<img/);
  assert.match(markup, /&lt;img src=x/);
});

test("commit names are one finding with the commits and no button to the code", () => {
  const commits = [
    { id: "a".repeat(40), title: "update code" },
    { id: "b".repeat(40), title: "wip" },
  ];
  const markup = html({ report: report({ commits }) });
  assert.match(plain(markup), /2 commits do not follow Conventional Commits/);
  assert.match(plain(markup), /aaaaaaaa update code/);
  assert.match(plain(markup), /Should fix/);
  assert.doesNotMatch(markup, /Show in code/);
});

test("nothing found says how many files were read, without those that were too large", () => {
  const text = plain(html({ report: report({ unread: ["src/big.json", "src/other.json"] }) }));
  assert.match(text, /No problems in 7 files/);
  assert.match(text, /2 files are too large and were not checked/);
  assert.match(text, /src\/big\.json/);
});

test("with every check off the tab says so instead of claiming the code is clean", () => {
  const text = plain(html({ report: report({ findings: [at("any", "a.ts", 1)] }) }, { off: checkIds }));
  assert.match(text, /All checks are off/);
  assert.match(text, /0 of 6/);
  assert.doesNotMatch(text, /No problems/);
});

test("a request without files has nothing to review", () => {
  assert.match(plain(html({ report: report({ files: 0 }) })), /changes no files/);
});

test("the checks can be switched one by one, and sending code to AI starts off", () => {
  const markup = html({ report: report() }, { off: ["console"] });
  assert.equal(markup.match(/type="checkbox"/g).length, 7);
  assert.equal(markup.match(/checked=""/g).length, 5);
  assert.match(plain(markup), /5 of 6/);
});

test("a long list starts with its first 200 findings", () => {
  const findings = Array.from({ length: 230 }, (_, index) => at("any", "a.ts", index + 1));
  const markup = html({ report: report({ findings }) });
  assert.equal(markup.match(/<li class="review-finding"/g).length, 200);
  assert.match(plain(markup), /Show more \(200 of 230\)/);
});

test("Vietnamese is complete, and GitHub never reads merge request", () => {
  const all = {
    report: report({
      findings: checkIds.filter((id) => id !== "commits").map((id) => at(id, "a.ts", 1)),
      commits: [{ id: "a".repeat(40), title: "wip" }],
      unread: ["big.json"],
    }),
  };
  const vietnamese = plain(html(all, { language: "vi" }));
  assert.match(vietnamese, /Máy: 6 nhận xét\. Code không rời máy này\./);
  assert.match(vietnamese, /Bắt buộc/);
  assert.doesNotMatch(vietnamese, /mergeRequests\./);
  for (const language of ["en", "vi"])
    for (const checks of [all, { report: report({ files: 0 }) }, { report: report() }, null])
      assert.doesNotMatch(plain(html(checks, { language, wording: "github" })), /gitlab|merge request|\bMRs?\b/i);
});

const ai = (values = {}) => ({
  id: `ai:plan:${values.line ?? 10}`,
  source: "ai",
  level: "must",
  path: "a.ts",
  line: 10,
  code: `code ${values.line ?? 10}`,
  set: "Team",
  rule: "R1",
  comment: "Use a type.",
  head: "new",
  ...values,
});
const thread = {
  id: "1",
  notes: [
    {
      id: 1,
      body: "Why?",
      author: { name: "Other", username: "other" },
      system: false,
      resolvable: true,
      resolved: false,
      position: {
        position_type: "text",
        head_sha: "new",
        old_path: "a.ts",
        new_path: "a.ts",
        old_line: null,
        new_line: 20,
      },
    },
  ],
};
const picks = (markup) => markup.match(/<input[^>]*class="review-finding-pick"[^>]*>/g) ?? [];

test("nothing is ticked at first, and the button counts only what it would tick", () => {
  const findings = [ai(), ai({ line: 20 }), ai({ line: 30, head: "old" }), ai({ line: 40, level: "hint" })];
  const markup = html({ report: report() }, { rows: listed(findings, { discussions: [thread] }), reviewedAgain: true });
  const text = plain(markup);
  assert.equal(picks(markup).length, 4);
  assert.equal(picks(markup).filter((input) => input.includes("checked")).length, 0);
  assert.equal(picks(markup).filter((input) => input.includes("disabled")).length, 1);
  assert.match(text, /Select 1 must fix/);
  assert.match(text, /There is a thread on this line/);
  assert.match(text, /Not reviewed again/);
  assert.match(markup, /aria-disabled="true"[^>]*>Send comments…/);
});

test("handled findings leave the list and its counts, and can be opened again", () => {
  const findings = [ai(), ai({ line: 20 }), ai({ line: 30 })];
  const marks = [
    { finding: findings[1], text: null, skipped: true, sent: "no" },
    { finding: findings[2], text: null, skipped: false, sent: "yes" },
  ];
  const markup = html({ report: report() }, { rows: listed(findings, { marks }) });
  const text = plain(markup);
  assert.equal(markup.match(/<li class="review-finding"/g).length, 1);
  assert.match(text, /All 1 /);
  assert.match(text, /2 handled/);
  assert.match(text, /a\.ts:20 Skipped/);
  assert.match(text, /a\.ts:30 Sent/);
  assert.equal(markup.match(/>Put back</g).length, 1);
});

test("a changed text is shown as it will be sent, and is not lost with its finding", () => {
  const findings = [ai()];
  const marks = [{ finding: findings[0], text: "Please use **Order**.", skipped: false, sent: "no" }];
  assert.match(html({ report: report() }, { rows: listed(findings, { marks }) }), /<strong>Order<\/strong>/);
  const text = plain(html({ report: report() }, { gone: marks }));
  assert.match(text, /1 finding you changed is not reported any more/);
  assert.match(text, /Please use \*\*Order\*\*\./);
});

test("a closed request or new commits lock sending and say why", () => {
  for (const [lock, wording, reason] of [
    ["closed", "gitlab", /merge request is merged or closed/],
    ["closed", "github", /pull request is merged or closed/],
    ["outdated", "gitlab", /new commits/i],
  ]) {
    const markup = html({ report: report() }, { rows: listed([ai()]), lock, wording });
    assert.match(plain(markup), reason);
    assert.match(markup, /aria-disabled="true"[^>]*>Send comments…/);
  }
});

test("an unclear send stays in the list with a warning and is not picked by the button", () => {
  const findings = [ai()];
  const marks = [{ finding: findings[0], text: null, skipped: false, sent: "unsure" }];
  const markup = html({ report: report() }, { rows: listed(findings, { marks }) });
  const text = plain(markup);
  assert.match(text, /may have arrived/);
  assert.match(picks(markup)[0], /disabled/);
  assert.match(markup, />It did not arrive</);
  assert.doesNotMatch(text, /Select 1 must fix/);
});

test("the confirmation shows every comment exactly as it is sent and starts on Cancel", () => {
  const items = [
    { id: "1", place: "a.ts:10", body: "Use a <b>type</b>. (R1)", position: { new_line: 10 } },
    { id: "2", place: "b.ts", body: "`b.ts`: Split it.", position: null },
  ];
  const props = { iid: 7, items, error: null, lock: null, onLoad: noop, onSend: noop, onClose: noop };
  const markup = show(SendFindings, props);
  const text = plain(markup);
  assert.match(text, /Send 2 comments to !7/);
  assert.match(text, /1 on a line of code, 1 general/);
  assert.match(markup, /Use a &lt;b&gt;type&lt;\/b&gt;\. \(R1\)/);
  assert.match(markup, /data-autofocus="true"[^>]*>Cancel</);
  assert.match(plain(show(SendFindings, props, { wording: "github" })), /#7/);
  assert.match(plain(show(SendFindings, { ...props, items: null, error: "Error: gone" })), /gone/);
});
