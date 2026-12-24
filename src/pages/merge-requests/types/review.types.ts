import type { HostProvider } from "@/core/hosting/hosting";
import type { AiRequest } from "@/core/preferences/git-preferences";
import type { NewPosition } from "./merge-requests.types";

export type Level = "must" | "should" | "hint";
export type CheckId = "any" | "tsIgnore" | "console" | "axios" | "secret" | "commits";
export type CommitTitle = { id: string; title: string };
export type MachineReport = {
  files: number;
  findings: { check: string; path: string; line: number; code: string }[];
  commits: CommitTitle[];
  unread: string[];
};
type Found = { id: string; level: Level; path: string | null; line: number | null; code: string };
export type MachineFinding = Found & { source: "machine"; check: CheckId; commits: CommitTitle[] };
export type AiFinding = Found & { source: "ai"; set: string; rule: string | null; comment: string; head: string };
export type Finding = MachineFinding | AiFinding;
export type Mark = { finding: Finding; text: string | null; skipped: boolean; sent: "no" | "yes" | "unsure" };
export type Row = {
  finding: Finding;
  text: string;
  edited: boolean;
  state: "open" | "skipped" | "sent" | "unsure";
  talked: boolean;
  old: boolean;
};
export type ProjectReview = { checksOff: CheckId[]; ai: boolean; rulesOff: string[]; rules: string };

export type RuleSource = { kind: "file"; path: string } | { kind: "text"; text: string };
export type RuleScope = { kind: "all" } | { kind: "group"; group: string } | { kind: "project"; project: string };
export type RuleSet = { id: string; name: string; source: RuleSource; scope: RuleScope; files: string };
export type RuleInput = Pick<RuleSet, "id" | "name" | "source" | "files">;
export type RuleGroup = { id: string; name: string; paths: string[] };

export type ReviewRequest = {
  path: string;
  remote: string;
  provider: HostProvider;
  iid: number;
  base: string;
  head: string;
  sourceBranch: string;
  targetBranch: string;
  title: string;
  language: string;
  ai: AiRequest;
  rules: RuleInput[];
  checksOff: CheckId[];
  excluded: string[];
};
export type Held = "env" | "key" | "lock" | "binary" | "generated" | "tooLarge" | "deleted" | "unchanged" | "excluded";
export type PreparedFile = { path: string; status: string; size: number; masked: number; held: Held | null };
export type Prepared = {
  id: string | null;
  files: PreparedFile[];
  parts: { files: string[]; rules: number; size: number }[];
  rules: { id: string; name: string; used: boolean; error: string | null }[];
  problem: "noFiles" | "tooManyParts" | "rulesTooLong" | "rulesUnread" | null;
};
export type PartText = { system: string; message: string };

export type Rejected = { reason: "file" | "rule" | "unreadable"; text: string };
export type ReviewEvent =
  | { kind: "started"; part: number }
  | { kind: "findings"; part: number; findings: Omit<AiFinding, "id" | "source" | "head">[] }
  | { kind: "done"; part: number; rejected: Rejected[] }
  | { kind: "failed"; part: number; reason: string; rejected: Rejected[] };
export type ReviewPlan = { id: string; head: string; ai: AiRequest; setup: string; parts: string[][] };
export type ReviewPart = {
  files: string[];
  state: "waiting" | "running" | "done" | "failed";
  reason: string | null;
  rejected: Rejected[];
};
export type ReviewRun = Omit<ReviewPlan, "parts"> & {
  parts: ReviewPart[];
  found: { part: number; old: boolean; finding: AiFinding }[];
  count: number;
  running: boolean;
  stopped: boolean;
  error: string | null;
  at: number | null;
};
export type SavedReview = { at: number; run: ReviewRun | null; marks: Mark[] };
export type Outgoing = { id: string; place: string; body: string; position: NewPosition | null };
export type SendLock = "closed" | "outdated";
export type SendState = { state: "sending" | "sent" | "failed" | "unsure"; reason?: string | null };
export type AiModel = { slug: string; name: string; defaultReasoning: string; reasoning: string[] };
