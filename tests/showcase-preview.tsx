// Dev-only English showcase harness for capturing crisp, reproducible screenshots
// of the real Forktail UI. Production builds never import this file.
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Channel } from "@tauri-apps/api/core";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import App from "../src/app/App";
import { I18nProvider } from "../src/core/i18n/i18n";
import type { ChangedFile, WorktreeChanges } from "../src/core/git/worktree";
import type { PreflightReport, WorkflowDefinition } from "../src/pages/workflows/utils/workflows";
import type { Pipeline, PipelineDetail } from "../src/core/gitlab/gitlab";
import type { Commit, History } from "../src/core/types/git.types";
import type { MergeRequestDetail } from "../src/pages/merge-requests/types/merge-requests.types";
import type { MachineReport, Prepared, ReviewEvent } from "../src/pages/merge-requests/types/review.types";
import { version } from "../package.json" with { type: "json" };

const params = new URLSearchParams(location.search);
const scene = params.get("scene") ?? "graph";
const onGitHub = scene === "ai-review";
const say = (en: string, vi: string) => (params.get("language") === "vi" ? vi : en);

const REPO_MAIN = "/demo/acme-commerce";

const sha = (n: number) =>
  (0x9a4f0000 + n * 7919).toString(16).padStart(8, "0") +
  (0x2c810000 + n * 3571).toString(16).padStart(8, "0") +
  (0x7e130000 + n * 104729).toString(16).padStart(8, "0") +
  (0x4b550000 + n * 6133).toString(16).padStart(8, "0") +
  (0x1f0a0000 + n * 2297).toString(16).padStart(8, "0");

const baseNow = Math.floor(Date.now() / 1000) - 900;
const authors = [
  { name: "Elena Chen", email: "elena@acme.example" },
  { name: "Marcus Weber", email: "marcus@acme.example" },
  { name: "Priya Nair", email: "priya@acme.example" },
  { name: "Tomasz Nowak", email: "tomasz@acme.example" },
];

const mkCommit = (idNum: number, parents: number[], subject: string, authorIdx: number, hoursAgo: number): Commit => ({
  id: sha(idNum),
  parents: parents.map(sha),
  subject,
  author: authors[authorIdx].name,
  authorEmail: authors[authorIdx].email,
  timestamp: baseNow - hoursAgo * 3600,
});

// Rich multi-lane commit history with main, release/2.4, feat/checkout-tax, fix/webhook-retry, and tags.
const commits: Commit[] = [
  mkCommit(20, [19], "feat(tax): add EU VAT exemption rule for B2B invoices", 0, 1),
  mkCommit(19, [16], "test(tax): cover multi-currency rounding edge cases", 0, 3),
  mkCommit(18, [17, 15], "Merge branch 'fix/webhook-retry' into main", 1, 2),
  mkCommit(17, [16], "chore(release): prepare v2.4.0 changelog and lockfile", 2, 4),
  mkCommit(16, [14, 12], "Merge branch 'feat/saved-carts' into main", 0, 6),
  mkCommit(15, [13], "fix(webhooks): cap exponential backoff at 60 seconds", 3, 5),
  mkCommit(14, [11], "perf(graph): stream order totals without extra clone", 1, 9),
  mkCommit(13, [11], "fix(webhooks): persist idempotency key across retries", 3, 11),
  mkCommit(12, [10], "feat(cart): restore expired coupons on session resume", 2, 13),
  mkCommit(11, [9, 8], "Merge branch 'release/2.4' into main", 0, 18),
  mkCommit(10, [9], "feat(cart): add local draft persistence adapter", 2, 22),
  mkCommit(9, [7], "refactor(pricing): extract currency precision helper", 1, 28),
  mkCommit(8, [6], "fix(release): backport Stripe API version header", 0, 31),
  mkCommit(7, [6], "docs(api): document checkout error codes", 3, 36),
  mkCommit(6, [5, 4], "Merge branch 'feat/apple-pay' into main", 1, 44),
  mkCommit(5, [3], "chore(deps): bump rustls and reqwest patch releases", 2, 52),
  mkCommit(4, [3], "feat(payments): validate Apple Pay merchant session", 0, 56),
  mkCommit(3, [2], "feat(ledger): emit structured audit events on refund", 3, 72),
  mkCommit(2, [1], "ci: split integration tests into parallel matrix jobs", 1, 88),
  mkCommit(1, [], "Initial commit: acme-commerce workspace", 0, 120),
];

const mkFile = (
  path: string,
  status: string,
  indexStatus = " ",
  worktreeStatus = " ",
  originalPath: string | null = null,
): ChangedFile => ({ path, status, indexStatus, worktreeStatus, originalPath });

const normalChanges: WorktreeChanges = {
  bare: false,
  staged: [
    mkFile("src/checkout/vatRules.ts", "added", "A", " "),
    mkFile("src/checkout/summary.ts", "modified", "M", " "),
  ],
  unstaged: [
    mkFile("src/checkout/tax.ts", "modified", " ", "M"),
    mkFile("src/webhooks/retryPolicy.ts", "modified", " ", "M"),
    mkFile("docs/checkout-tax.md", "untracked", "?", "?"),
  ],
  conflicts: [],
};

const conflictChanges: WorktreeChanges = {
  bare: false,
  staged: [mkFile("src/checkout/vatRules.ts", "added", "A", " ")],
  unstaged: [],
  conflicts: [
    mkFile("src/checkout/pricing.ts", "conflicted", "U", "U"),
    mkFile("src/checkout/tax.ts", "conflicted", "U", "U"),
  ],
};

const taxPatch = `diff --git a/src/checkout/tax.ts b/src/checkout/tax.ts
--- a/src/checkout/tax.ts
+++ b/src/checkout/tax.ts
@@ -12,15 +12,21 @@ export interface TaxContext {
   country: string;
   currency: string;
   vatId?: string;
+  reverseCharge?: boolean;
 }
 
 export function calculateLineTax(amountCents: number, ctx: TaxContext): number {
-  const rate = lookupRate(ctx.country);
-  return Math.round(amountCents * rate);
+  if (ctx.reverseCharge && isEuCountry(ctx.country) && validateVatId(ctx.vatId)) {
+    return 0;
+  }
+  const rate = lookupRate(ctx.country);
+  const precision = currencyPrecision(ctx.currency);
+  return roundHalfEven(amountCents * rate, precision);
 }
 
 export function formatTaxBreakdown(subtotal: number, tax: number): string {
-  return \`Subtotal: \${subtotal} · Tax: \${tax}\`;
+  const total = subtotal + tax;
+  return \`Subtotal: \${subtotal} · Tax: \${tax} · Total: \${total}\`;
 }
`;

const conflictOurs = `export interface CartLine {
  sku: string;
  unitPriceCents: number;
  quantity: number;
  taxExempt?: boolean;
}

export function calculateSubtotal(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
}

export function applyDiscount(subtotalCents: number, couponRate: number): number {
  const cappedRate = Math.min(couponRate, 0.35);
  return Math.max(0, Math.round(subtotalCents * (1 - cappedRate)));
}
`;

const conflictTheirs = `export interface CartLine {
  sku: string;
  unitPriceCents: number;
  quantity: number;
  taxExempt?: boolean;
}

export function calculateSubtotal(lines: CartLine[]): number {
  let subtotal = 0;
  for (const line of lines) {
    if (line.quantity <= 0) continue;
    subtotal += line.unitPriceCents * line.quantity;
  }
  return subtotal;
}

export function applyDiscount(subtotalCents: number, couponRate: number): number {
  if (couponRate <= 0) return subtotalCents;
  const discount = Math.floor(subtotalCents * Math.min(couponRate, 0.4));
  return Math.max(0, subtotalCents - discount);
}
`;

const conflictWorktree = `export interface CartLine {
  sku: string;
  unitPriceCents: number;
  quantity: number;
  taxExempt?: boolean;
}

<<<<<<< HEAD
export function calculateSubtotal(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
}
=======
export function calculateSubtotal(lines: CartLine[]): number {
  let subtotal = 0;
  for (const line of lines) {
    if (line.quantity <= 0) continue;
    subtotal += line.unitPriceCents * line.quantity;
  }
  return subtotal;
}
>>>>>>> feat/checkout-tax

export const DEFAULT_CURRENCY = "EUR";

<<<<<<< HEAD
export function applyDiscount(subtotalCents: number, couponRate: number): number {
  const cappedRate = Math.min(couponRate, 0.35);
  return Math.max(0, Math.round(subtotalCents * (1 - cappedRate)));
}
=======
export function applyDiscount(subtotalCents: number, couponRate: number): number {
  if (couponRate <= 0) return subtotalCents;
  const discount = Math.floor(subtotalCents * Math.min(couponRate, 0.4));
  return Math.max(0, subtotalCents - discount);
}
>>>>>>> feat/checkout-tax
`;

const workflowList: WorkflowDefinition[] = [
  {
    id: "wf-release-train",
    name: "Release train (dev → staging → main + Tag)",
    description: "Promote tested commits across environments and push a signed SemVer release tag.",
    scope: "shared",
    repoPath: REPO_MAIN,
    favorite: true,
    steps: [
      { type: "fetch", remote: "origin", prune: true },
      {
        type: "promote",
        source: "dev",
        target: "staging",
        strategy: "fast-forward",
        pullBefore: true,
        pushAfter: true,
        remote: "origin",
      },
      {
        type: "promote",
        source: "staging",
        target: "main",
        strategy: "no-ff",
        pullBefore: true,
        pushAfter: true,
        remote: "origin",
      },
      {
        type: "createTag",
        name: "v2.5.0",
        message: "Release {{tag}}",
        push: true,
        remote: "origin",
        promptName: true,
      },
    ],
    guardrails: { autoStash: true, restoreBranch: true },
    lastRunAt: Date.now() - 86400_000 * 2,
    lastRunStatus: "completed",
  },
  {
    id: "wf-hotfix-sync",
    name: "Hotfix backport (main → release/2.4)",
    description: "Bring latest production fixes back to the active maintenance branch.",
    scope: "repo",
    repoPath: REPO_MAIN,
    favorite: true,
    steps: [
      { type: "fetch", remote: "origin", prune: true },
      {
        type: "promote",
        source: "main",
        target: "release/2.4",
        strategy: "auto",
        pullBefore: true,
        pushAfter: true,
        remote: "origin",
      },
    ],
    guardrails: { autoStash: true, restoreBranch: true },
    lastRunAt: Date.now() - 86400_000 * 6,
    lastRunStatus: "completed",
  },
  {
    id: "wf-quick-tag",
    name: "Tag & publish release",
    description: "Create an annotated SemVer tag on the current branch and push to origin.",
    scope: "global",
    repoPath: null,
    favorite: false,
    steps: [
      {
        type: "createTag",
        name: "v2.5.0",
        message: "Release {{tag}}",
        push: true,
        remote: "origin",
        promptName: true,
      },
    ],
    guardrails: { autoStash: false, restoreBranch: false },
    lastRunAt: null,
    lastRunStatus: null,
  },
];

const preflightReport: PreflightReport = {
  workflowId: "wf-release-train",
  workflowName: "Release train (dev → staging → main + Tag)",
  scope: "shared",
  currentBranch: "main",
  workingTreeClean: false,
  dirtyCount: 5,
  willAutoStash: true,
  latestTag: "v2.4.0",
  suggestedPatch: "v2.4.1",
  suggestedMinor: "v2.5.0",
  suggestedMajor: "v3.0.0",
  needsTagInput: true,
  defaultTag: "v2.5.0",
  untrustedCommands: [],
  stepPreviews: [
    {
      index: 0,
      summary: "Fetch origin (--prune)",
      detail: "Sync remote-tracking branches before checking fast-forward eligibility.",
      commitsCount: null,
      fastForward: null,
      warning: null,
      commandPreview: "git fetch origin --prune",
    },
    {
      index: 1,
      summary: "Promote dev → staging",
      detail: "Fast-forward staging and push to origin/staging.",
      commitsCount: 4,
      fastForward: true,
      warning: null,
      commandPreview: "git merge --ff-only dev && git push origin staging",
    },
    {
      index: 2,
      summary: "Promote staging → main",
      detail: "Create merge commit on main and push to origin/main.",
      commitsCount: 6,
      fastForward: false,
      warning: null,
      commandPreview: "git merge --no-ff staging && git push origin main",
    },
    {
      index: 3,
      summary: "Create & push tag v2.5.0",
      detail: "Annotated tag on main pushed to origin.",
      commitsCount: null,
      fastForward: null,
      warning: null,
      commandPreview: "git tag -a v2.5.0 -m 'Release v2.5.0' && git push origin v2.5.0",
    },
  ],
};

const nowIso = (minsAgo: number) => new Date(Date.now() - minsAgo * 60_000).toISOString();

const pipelines: Pipeline[] = [
  {
    id: 48219,
    iid: 914,
    name: "feat(tax): add EU VAT exemption rule for B2B invoices",
    title: "feat(tax): add EU VAT exemption rule for B2B invoices",
    status: "failed",
    ref: "feat/checkout-tax",
    sha: sha(20),
    source: "push",
    created_at: nowIso(4),
    web_url: "https://gitlab.example/acme/acme-commerce/-/pipelines/48219",
    duration: 142,
    user: { name: "Elena Chen", username: "elena" },
  },
  {
    id: 48215,
    iid: 913,
    name: "Merge branch 'fix/webhook-retry' into main",
    title: "Merge branch 'fix/webhook-retry' into main",
    status: "running",
    ref: "main",
    sha: sha(18),
    source: "push",
    created_at: nowIso(12),
    web_url: "https://gitlab.example/acme/acme-commerce/-/pipelines/48215",
    duration: 86,
    user: { name: "Marcus Weber", username: "marcus" },
  },
  {
    id: 48204,
    iid: 912,
    name: "chore(release): prepare v2.4.0 changelog and lockfile",
    title: "chore(release): prepare v2.4.0 changelog and lockfile",
    status: "success",
    ref: "v2.4.0",
    sha: sha(17),
    source: "push",
    created_at: nowIso(75),
    web_url: "https://gitlab.example/acme/acme-commerce/-/pipelines/48204",
    duration: 214,
    user: { name: "Priya Nair", username: "priya" },
  },
  {
    id: 48190,
    iid: 911,
    name: "Merge branch 'feat/saved-carts' into main",
    title: "Merge branch 'feat/saved-carts' into main",
    status: "success",
    ref: "main",
    sha: sha(16),
    source: "merge_request_event",
    created_at: nowIso(185),
    web_url: "https://gitlab.example/acme/acme-commerce/-/pipelines/48190",
    duration: 198,
    user: { name: "Elena Chen", username: "elena" },
  },
];

const pipelineDetailMap: Record<number, PipelineDetail> = {
  48219: {
    pipeline: pipelines[0],
    stages: ["build", "test", "security", "deploy"],
    triggers: [],
    jobs: [
      {
        id: 901,
        name: "typecheck",
        stage: "build",
        status: "success",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/901",
        duration: 24,
        allow_failure: false,
        downstream_pipeline: null,
      },
      {
        id: 902,
        name: "bundle-assets",
        stage: "build",
        status: "success",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/902",
        duration: 31,
        allow_failure: false,
        downstream_pipeline: null,
      },
      {
        id: 903,
        name: "unit-tests",
        stage: "test",
        status: "success",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/903",
        duration: 48,
        allow_failure: false,
        downstream_pipeline: null,
      },
      {
        id: 904,
        name: "integration-tests",
        stage: "test",
        status: "failed",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/904",
        duration: 63,
        allow_failure: false,
        downstream_pipeline: null,
      },
      {
        id: 905,
        name: "dependency-audit",
        stage: "security",
        status: "success",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/905",
        duration: 19,
        allow_failure: true,
        downstream_pipeline: null,
      },
      {
        id: 906,
        name: "deploy-staging",
        stage: "deploy",
        status: "manual",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/906",
        duration: null,
        allow_failure: false,
        downstream_pipeline: null,
      },
    ],
  },
  48215: {
    pipeline: pipelines[1],
    stages: ["build", "test", "deploy"],
    triggers: [],
    jobs: [
      {
        id: 911,
        name: "typecheck",
        stage: "build",
        status: "success",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/911",
        duration: 22,
        allow_failure: false,
        downstream_pipeline: null,
      },
      {
        id: 912,
        name: "unit-tests",
        stage: "test",
        status: "running",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/912",
        duration: 41,
        allow_failure: false,
        downstream_pipeline: null,
      },
      {
        id: 913,
        name: "deploy-prod",
        stage: "deploy",
        status: "created",
        web_url: "https://gitlab.example/acme/acme-commerce/-/jobs/913",
        duration: null,
        allow_failure: false,
        downstream_pipeline: null,
      },
    ],
  },
};

const failedJobLogText = [
  "\x1b[32;1m$ npm run test:integration -- --filter=checkout-tax\x1b[0m",
  "RUN  v2.1.4 /builds/acme/acme-commerce",
  " \x1b[32m✓\x1b[0m tests/checkout/vatRules.spec.ts (6 tests) 142ms",
  " \x1b[32m✓\x1b[0m tests/checkout/rounding.spec.ts (11 tests) 218ms",
  " \x1b[31m×\x1b[0m tests/checkout/reverseCharge.spec.ts (4 tests | \x1b[31m1 failed\x1b[0m) 309ms",
  "",
  "\x1b[31;1mFAIL\x1b[0m  reverseCharge > applies 0% VAT for valid DE company VAT ID",
  "  AssertionError: expected \x1b[31m1900\x1b[0m to be \x1b[32m0\x1b[0m",
  "  \x1b[2m❯ src/checkout/tax.ts:20:10\x1b[0m",
  "    19|   if (ctx.reverseCharge && isEuCountry(ctx.country) && validateVatId(ctx.vatId)) {",
  "    20|     return 0;",
  "",
  "\x1b[31;1mERROR: Job failed: exit code 1\x1b[0m",
].join("\n");

const reviewRequests: Record<string, { iid: number; title: string; source: string; author: string }> = {
  "acme-commerce": {
    iid: 128,
    title: "Exempt EU businesses from VAT",
    source: "feat/checkout-tax",
    author: "Marcus Weber",
  },
  "acme-inventory": {
    iid: 64,
    title: "Reserve stock before checkout",
    source: "feat/stock-hold",
    author: "Tomasz Nowak",
  },
  "acme-auth": { iid: 31, title: "Rotate session keys weekly", source: "chore/key-rotation", author: "Priya Nair" },
};
const reviewRefs = { base_sha: sha(16), start_sha: sha(16), head_sha: sha(20) };
const mergeRequest = (name: string) => {
  const { iid, title, source, author } = reviewRequests[name];
  return {
    iid,
    title,
    description:
      "Applies the reverse charge when the buyer has a valid EU VAT ID.\n\n- Adds `reverseCharge` to the tax context\n- Rounds with the currency's precision",
    state: "opened",
    source_branch: source,
    target_branch: "main",
    source_project_id: 101,
    target_project_id: 101,
    author: { name: author, username: author.split(" ")[0].toLowerCase() },
    web_url: onGitHub
      ? `https://github.com/acme/${name}/pull/${iid}`
      : `https://gitlab.example/acme/${name}/-/merge_requests/${iid}`,
    draft: false,
    created_at: nowIso(130),
    updated_at: nowIso(18),
    sha: reviewRefs.head_sha,
    has_conflicts: false,
    merge_status: "can_be_merged",
    detailed_merge_status: "mergeable",
    changes_count: "4",
    diff_refs: reviewRefs,
    user: { can_merge: true },
  };
};
const reviewDetail = (name: string): MergeRequestDetail => ({
  request: mergeRequest(name),
  commits: commits.slice(0, 2).map(({ id, subject, author }, i) => ({
    id,
    title: subject,
    author_name: author,
    created_at: nowIso(60 + i * 120),
  })),
  discussions: [
    {
      id: "rounding",
      notes: [
        {
          id: 1,
          body: "Does this keep the old result for currencies without decimals, such as JPY?",
          author: { name: "Priya Nair", username: "priya" },
          created_at: nowIso(42),
          system: false,
          resolvable: true,
          resolved: false,
          position: {
            position_type: "text",
            head_sha: reviewRefs.head_sha,
            old_path: "src/checkout/tax.ts",
            new_path: "src/checkout/tax.ts",
            old_line: null,
            new_line: 24,
          },
        },
        {
          id: 2,
          body: "Yes. `currencyPrecision` returns 0 for JPY, and I added a test for it.",
          author: { name: "Marcus Weber", username: "marcus" },
          created_at: nowIso(20),
          system: false,
          resolvable: true,
          resolved: false,
          position: null,
        },
      ],
    },
  ],
  pipelines: [{ ...pipelines[3], id: 48230, iid: 915, sha: reviewRefs.head_sha }],
  approvals: { approved_by: [], user_can_approve: true, user_has_approved: false },
});

const requestFiles = [
  mkFile("src/checkout/tax.ts", "modified"),
  mkFile("src/checkout/summary.ts", "modified"),
  mkFile("src/checkout/vatRules.ts", "added"),
  mkFile("tests/checkout/tax.spec.ts", "modified"),
];
const machineReport: MachineReport = {
  files: requestFiles.length,
  findings: [
    { check: "console", path: "src/checkout/summary.ts", line: 41, code: 'console.log("tax summary", summary);' },
  ],
  commits: [],
  unread: [],
};
const ruleSet = say("Checkout rules", "Quy tắc checkout");
const preparedReview: Prepared = {
  id: "sample",
  files: requestFiles.map(({ path, status }) => ({ path, status, size: 2140, masked: 0, held: null })),
  parts: [{ files: requestFiles.map(({ path }) => path), rules: 1, size: 8560 }],
  rules: [{ id: "checkout", name: ruleSet, used: true, error: null }],
  problem: null,
};
const reviewEvents: ReviewEvent[] = [
  { kind: "started", part: 0 },
  {
    kind: "findings",
    part: 0,
    findings: [
      {
        level: "must",
        path: "src/checkout/vatRules.ts",
        line: 8,
        code: 'const EU_COUNTRIES = ["AT", "BE", "BG", "DE", "FR", "GB", "IT", "NL"];',
        set: ruleSet,
        rule: "2.1",
        comment: say(
          "The UK left the EU in 2020. With `GB` in this list, UK buyers are charged 0% VAT by mistake.",
          "Anh đã rời EU từ năm 2020. Còn `GB` trong danh sách này thì khách ở Anh bị tính nhầm VAT 0%.",
        ),
      },
      {
        level: "should",
        path: "src/checkout/tax.ts",
        line: 29,
        code: "return `Subtotal: ${subtotal} · Tax: ${tax} · Total: ${total}`;",
        set: ruleSet,
        rule: "1.4",
        comment: say(
          "These amounts are in cents, so €12.50 shows as 1250. Use `formatMoney`.",
          "Các số này tính bằng cent nên €12.50 hiện thành 1250. Dùng `formatMoney`.",
        ),
      },
      {
        level: "hint",
        path: "tests/checkout/tax.spec.ts",
        line: 58,
        code: 'it("charges no VAT for a valid German VAT ID", () => {',
        set: ruleSet,
        rule: null,
        comment: say(
          "Only a valid ID is tested. Add a case for an ID that has expired.",
          "Mới kiểm tra mã hợp lệ. Thêm một trường hợp cho mã đã hết hạn.",
        ),
      },
    ],
  },
  { kind: "done", part: 0, rejected: [] },
];

const groupBranch = (path: string) =>
  path.endsWith("payments") ? "feat/idempotency" : path.endsWith("storefront") ? "release/2.4" : "main";

mockWindows("main");
Object.defineProperty(globalThis, "isTauri", { value: true, configurable: true });

mockIPC(
  async (command, args) => {
    const values = (args ?? {}) as Record<string, unknown>;
    const path = String(values.path ?? (values.target as { path?: string } | undefined)?.path ?? REPO_MAIN);
    const name = path.split("/").pop() ?? "acme-commerce";
    if (command === "github_remotes") {
      return onGitHub
        ? [{ name: "origin", host: "github.com", project: "acme/" + name, instance: "https://github.com/" }]
        : [];
    }
    if (command === "gitlab_merge_request_inbox" || command === "github_pull_request_inbox") {
      return name in reviewRequests ? [{ ...mergeRequest(name), unresolved: 0, pipeline: null }] : [];
    }
    if (command === "gitlab_merge_request_detail" || command === "github_pull_request_detail") {
      return reviewDetail(name);
    }
    if (command === "repository_merge_request_files") return requestFiles;
    if (command === "repository_merge_request_checks") return machineReport;
    if (command === "review_prepare") return preparedReview;
    if (command === "review_run") {
      const { onmessage } = values.onEvent as Channel<ReviewEvent>;
      reviewEvents.forEach((event) => onmessage(event));
      return;
    }
    if (command === "repository_merge_request_diff") {
      return {
        path: String(values.filePath),
        originalPath: null,
        status: "modified",
        group: "committed",
        conflict: false,
        binary: false,
        image: false,
        truncated: false,
        patch: taxPatch,
        message: null,
      };
    }
    if (command === "repository_last_fetch") return { at: baseNow + 840, failed: false };
    if (command === "repository_commit_check") return { snapshot: "sample", complete: true, files: [] };
    if (command === "repository_environments") {
      const index = ["commerce", "payments", "storefront", "inventory", "shipping"].indexOf(name.slice(5));
      return {
        remote: "origin",
        development: "dev",
        staging: "staging",
        production: "main",
        productionChoices: ["main"],
        shallow: false,
        pendingStaging: [3, 0, 5, 2, 0][index],
        pendingProduction: [1, 4, 0, 2, 0][index],
        missingInDevelopment: index === 1 ? 1 : 0,
        lastFetch: { at: baseNow + 840, failed: false },
      };
    }
    if (command === "repository_environment_commits") {
      return [
        "feat(tax): handle EU VAT exemptions",
        "fix(cart): preserve quantities on refresh",
        "test(checkout): cover currency rounding",
      ].map((subject, i) => ({
        subject,
        id: sha(20 - i),
        author: authors[i % authors.length].name,
        timestamp: baseNow - i * 3600,
      }));
    }

    if (command === "plugin:app|version") return version;
    if (command === "plugin:updater|check") return null;
    if (command === "plugin:webview|set_webview_zoom") return;
    if (command === "request_notification_permission" || command === "send_desktop_notification") return null;
    if (command.startsWith("plugin:menu|") || command.startsWith("plugin:window|")) return;

    if (command === "open_repository") {
      return {
        name,
        path,
        gitDir: `${path}/.git`,
        branch: "main",
        head: sha(18),
        bare: false,
      };
    }

    if (command === "repository_history") {
      const changes = scene === "conflict" ? conflictChanges : normalChanges;
      const result: History = {
        githubRepository: "acme/acme-commerce",
        commits,
        hasMore: false,
        refs: [
          { name: "main", kind: "local", target: sha(18), current: true, upstream: "origin/main" },
          {
            name: "feat/checkout-tax",
            kind: "local",
            target: sha(20),
            current: false,
            upstream: "origin/feat/checkout-tax",
          },
          { name: "fix/webhook-retry", kind: "local", target: sha(15), current: false },
          { name: "release/2.4", kind: "local", target: sha(8), current: false, upstream: "origin/release/2.4" },
          { name: "origin/main", kind: "remote", target: sha(17), current: false },
          { name: "origin/feat/checkout-tax", kind: "remote", target: sha(20), current: false },
          { name: "origin/release/2.4", kind: "remote", target: sha(8), current: false },
          { name: "v2.4.0", kind: "tag", target: sha(17), current: false, annotated: true },
          { name: "v2.3.2", kind: "tag", target: sha(6), current: false, annotated: true },
          { name: "HEAD", kind: "head", target: sha(18), current: true },
        ],
        wip: {
          staged: changes.staged.length,
          unstaged: changes.unstaged.filter((e) => e.status !== "untracked").length,
          untracked: changes.unstaged.filter((e) => e.status === "untracked").length,
          conflicts: changes.conflicts.length,
          files: new Set([...changes.staged, ...changes.unstaged, ...changes.conflicts].map((e) => e.path)).size,
          parent: sha(18),
        },
      };
      return result;
    }

    if (command === "repository_changes") {
      return scene === "conflict" ? conflictChanges : normalChanges;
    }

    if (command === "repository_sync_status") {
      return { ahead: 1, behind: 0, published: 1 };
    }

    if (command === "repository_git_account") {
      return { id: "elena", name: "Elena Chen", email: "elena@acme.example", sshKeyPath: null };
    }

    if (command === "repository_remotes") {
      return [{ name: "origin", fetchUrl: "https://gitlab.example/acme/acme-commerce.git", pushUrl: null }];
    }

    if (command === "repository_stashes") {
      return [{ id: sha(501), message: "WIP on feat/checkout-tax: draft Swiss VAT table", selector: "stash@{0}" }];
    }

    if (command === "repository_worktrees") {
      return [
        {
          path: REPO_MAIN,
          head: sha(18),
          branch: "main",
          main: true,
          current: true,
          bare: false,
          locked: null,
          prunable: false,
          changes: 5,
        },
        {
          path: `${REPO_MAIN}.worktrees/release-2.4`,
          head: sha(8),
          branch: "release/2.4",
          main: false,
          current: false,
          bare: false,
          locked: null,
          prunable: false,
          changes: 0,
        },
      ];
    }

    if (command === "repository_group_status") {
      return (values.paths as string[]).map((p, index) => ({
        path: p,
        root: p,
        commonDir: `${p}/.git`,
        bare: false,
        mirror: false,
        head: sha(18),
        upstreamHead: sha(17),
        upstreamGone: false,
        untracked: 0,
        operation: null,
        lastFetch: { at: baseNow + 840, failed: false },
        problem: null,
        branch: groupBranch(p),
        upstream: `origin/${groupBranch(p)}`,
        ahead: p.endsWith("commerce") ? 1 : p.endsWith("auth") ? 3 : 0,
        behind: p.endsWith("payments") ? 2 : p.endsWith("gateway") ? 4 : 0,
        changes: p.endsWith("commerce") ? 5 : p.endsWith("storefront") ? 2 : p.endsWith("events") ? 1 : 0,
        conflicts: 0,
        error: null,
        index,
      }));
    }

    if (command === "repository_commit_operation") {
      if (scene === "conflict") {
        return {
          kind: "merge",
          active: true,
          conflicts: 2,
          detail: "",
          source: "feat/checkout-tax",
          target: "main",
        };
      }
      return { kind: null, active: false, conflicts: 0, detail: "" };
    }

    if (command === "repository_cherry_pick") {
      return { active: false, conflicts: 0, detail: "" };
    }

    if (command === "repository_diff") {
      const filePath = String(values.filePath ?? "src/checkout/tax.ts");
      return {
        path: filePath,
        originalPath: null,
        status: "modified",
        group: String(values.group ?? "unstaged"),
        conflict: values.group === "conflicts",
        binary: false,
        image: false,
        truncated: false,
        patch: taxPatch,
        message: null,
      };
    }

    if (command === "repository_conflict") {
      return {
        path: String(values.filePath ?? "src/checkout/pricing.ts"),
        head: sha(18),
        branch: "main",
        entries: "",
        ours: { id: sha(18), mode: "100644", text: conflictOurs },
        theirs: { id: sha(20), mode: "100644", text: conflictTheirs },
        worktree: conflictWorktree,
        fileMode: "100644",
        markerSize: 7,
        large: false,
      };
    }

    if (command === "repository_commit_details") {
      const target = commits.find((c) => c.id === values.commitId) ?? commits[2];
      return {
        ...target,
        message: `${target.subject}\n\nIncludes backoff cap and idempotency key persistence for webhook delivery retries.`,
        committer: target.author,
        committerEmail: target.authorEmail,
        committerTimestamp: target.timestamp,
        files: [
          mkFile("src/webhooks/retryPolicy.ts", "modified"),
          mkFile("src/webhooks/idempotencyStore.ts", "added"),
          mkFile("tests/webhooks/retryPolicy.spec.ts", "modified"),
        ],
      };
    }

    if (command === "repository_activity") {
      return [
        {
          id: 2,
          operation: "git fetch origin --prune",
          startedAt: Date.now() - 45_000,
          durationMs: 312,
          status: "success",
          exitCode: 0,
          output: "",
          hooksAvailable: false,
          truncated: false,
          hooks: [],
        },
        {
          id: 1,
          operation: "git merge --no-ff fix/webhook-retry",
          startedAt: Date.now() - 180_000,
          durationMs: 94,
          status: "success",
          exitCode: 0,
          output: "",
          hooksAvailable: true,
          truncated: false,
          hooks: [{ name: "post-merge", exitCode: 0, durationMs: 28 }],
        },
      ];
    }

    if (command === "workflows_list") return workflowList;
    if (command === "workflows_active_run") return null;
    if (command === "workflows_preflight") return preflightReport;
    if (command === "workflows_clear_run") return null;

    if (command === "gitlab_remotes") {
      if (onGitHub) return [];
      return [{ name: "origin", host: "gitlab.example", project: "acme/" + name, instance: "https://gitlab.example/" }];
    }
    if (command === "gitlab_project") {
      return {
        id: 101,
        name: "acme-commerce",
        path_with_namespace: "acme/acme-commerce",
        web_url: "https://gitlab.example/acme/acme-commerce",
      };
    }
    if (command === "gitlab_pipelines") {
      if (["workspace", "pull"].includes(scene)) {
        const status = name === "acme-commerce" ? "failed" : name === "acme-payments" ? "running" : "success";
        return {
          items: [{ ...pipelines[0], ref: String(values.reference || "main"), status }],
          nextPage: null,
        };
      }
      return { items: pipelines, nextPage: null };
    }
    if (command === "gitlab_pipeline_detail") {
      const id = Number(values.pipelineId ?? 48219);
      return pipelineDetailMap[id] ?? pipelineDetailMap[48219];
    }
    if (command === "gitlab_job_log") {
      return { text: failedJobLogText, truncated: false };
    }

    if (command === "repository_undo_state") {
      return {
        undo: {
          id: 1,
          kind: "merge",
          name: "fix/webhook-retry",
          detail: "Merge branch 'fix/webhook-retry' into main",
          changes: [{ kind: "move", name: "main", from: sha(17), to: sha(18) }],
          blocked: null,
          pushed: [],
          note: null,
        },
        redo: null,
      };
    }

    if (command === "repository_fetch") {
      return { status: "completed", message: "Fetched origin." };
    }

    throw new Error(`Unmocked command in showcase fixture: ${command}`);
  },
  { shouldMockEvents: true },
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T extends Element>(selector: string, timeoutMs = 4000): Promise<T | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = document.querySelector<T>(selector);
    if (el) return el;
    await sleep(40);
  }
  return null;
}

function ShowcaseHarness() {
  useEffect(() => {
    let cancelled = false;
    async function driveScene() {
      // Wait for graph to mount and settle
      await waitFor(".commit-select", 4000);
      await sleep(250);
      if (cancelled) return;

      if (scene === "environments") {
        document.querySelector<HTMLButtonElement>(".environment-switch")?.click();
        const count = await waitFor<HTMLButtonElement>(".environment-count");
        if (!cancelled) count?.click();
      } else if (scene === "pull") {
        Array.from(document.querySelectorAll<HTMLButtonElement>("button"))
          .find((b) => /^Pull…?$/.test(b.textContent?.trim() ?? "") && !b.classList.contains("dashboard-next"))
          ?.click();
        await waitFor(".pull-ready", 8000);
        await sleep(200);
      } else if (scene === "review" || scene === "ai-review") {
        document.querySelector<HTMLButtonElement>(".merge-requests-button")?.click();
        const request = await waitFor<HTMLButtonElement>('[data-request^="/demo/acme-commerce "]', 8000);
        request?.click();
        await waitFor(".merge-request-overview");
        const views = document.querySelectorAll<HTMLButtonElement>(".merge-request-header .dialog-segments button");
        views[scene === "review" ? 1 : 2]?.click();
        if (scene === "review") await waitFor("[data-notes]");
        else {
          (await waitFor<HTMLButtonElement>(".review-ai-actions button"))?.click();
          (await waitFor<HTMLButtonElement>('.review-preview .primary[aria-disabled="false"]'))?.click();
          await waitFor(".review-finding:nth-child(4)");
          document.querySelector<HTMLButtonElement>(".review-toolbar > button")?.click();
          const now = Date.now;
          Date.now = () => now() + 120_000;
          views[1]?.click();
          await waitFor("[data-notes]");
          views[2]?.click();
        }
        await sleep(300);
      } else if (scene === "graph") {
        // Ensure Local branches and Tags are visible cleanly
        await sleep(150);
      } else if (scene === "staging") {
        // Click src/checkout/tax.ts in Unstaged changes
        const fileButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
        const taxBtn = fileButtons.find((b) => b.textContent?.includes("tax.ts"));
        taxBtn?.click();
        await waitFor(".diff-line-toggle", 3000);
        await sleep(150);
        // Switch to Split view if button is present
        const splitBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
          /^(Split|Hai cột)$/.test(b.textContent?.trim() ?? ""),
        );
        splitBtn?.click();
        await sleep(180);
        // Select 3 lines to showcase line-level staging
        const toggles = Array.from(document.querySelectorAll<HTMLButtonElement>(".diff-line-toggle"));
        for (const toggle of toggles.slice(1, 4)) {
          toggle.click();
          await sleep(40);
        }
        await sleep(150);
      } else if (scene === "workflows") {
        const wfBtn = document.querySelector<HTMLButtonElement>('nav.navigation-rail button[aria-label*="Workflow"]');
        wfBtn?.click();
        await waitFor(".workflows-panel, .workflow-card, .wf-card", 3000);
        await sleep(200);
        // Click Run on the first workflow to display the preflight dry-run preview
        const runBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
          (b) => /^Run(\s|$)/i.test(b.textContent?.trim() ?? "") && !b.disabled,
        );
        runBtn?.click();
        await sleep(300);
      } else if (scene === "conflict") {
        // If the merge banner has a "Show changes" button, click it so the Changes panel shows conflicted files
        const showChangesBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
          /Show changes|Xem thay đổi/i.test(b.textContent?.trim() ?? ""),
        );
        showChangesBtn?.click();
        await sleep(200);
        // Click pricing.ts in Conflicts section
        const conflictBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
          b.textContent?.includes("pricing.ts"),
        );
        conflictBtn?.click();
        await waitFor(".conflict-resolution, .conflict-editor, .conflict-panel, .conflict-workspace", 3000);
        await sleep(300);
        // Resolve the first conflict block so progress bar + resolved state show cleanly
        const pickButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).filter((b) =>
          /Take block B|Lấy khối B/i.test(b.textContent?.trim() ?? ""),
        );
        pickButtons[0]?.click();
        await sleep(200);
      } else if (scene === "gitlab") {
        const glBtn = document.querySelector<HTMLButtonElement>(
          'nav.navigation-rail button[aria-label*="GitLab"], nav.navigation-rail button[aria-label*="Pipeline"]',
        );
        glBtn?.click();
        await waitFor(".gitlab-pipelines, .pipeline-stage, .pipeline-job, .gitlab-stage-column", 3000);
        await sleep(350);
        // Arm the notification bell on the running pipeline (#913)
        const bellButtons = Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            'button[aria-label*="Notify"], button[aria-label*="Watch"], button[aria-label*="Alert"], button[title*="Notify"], button[title*="Watch"]',
          ),
        );
        bellButtons[0]?.click();
        await sleep(150);
        // Open the failed integration-tests job log
        const jobBtn = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
          b.textContent?.includes("integration-tests"),
        );
        jobBtn?.click();
        await waitFor(".gitlab-job-log", 3000);
        await sleep(250);
      }

      // Blur focus so screenshots don't show stray focus rings
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      document.documentElement.dataset.showcaseReady = "true";
    }
    void driveScene();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <I18nProvider>
      <App />
    </I18nProvider>
  );
}

createRoot(document.getElementById("root")!).render(<ShowcaseHarness />);
