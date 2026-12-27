export type Severity = "critical" | "high" | "medium" | "low" | "info" | "unknown";
export type Category =
  "dependencies" | "source_security" | "secrets" | "infrastructure" | "container" | "code_quality" | "unknown";
export type Counts = Record<Severity, number>;
export type CheckState =
  | "checked"
  | "unconfirmed"
  | "incomplete"
  | "failed"
  | "not_scanned"
  | "nothing_to_check"
  | "excluded"
  | "not_evaluated";
export type FindingStatus =
  "open" | "acknowledged" | "accepted_risk" | "false_positive" | "verified_fixed" | "ignored_by_tool";

export type SecurityStep = {
  kind: "update_package" | "remove_secret" | "review_result" | "check_public_key";
  category: Category;
  severity: Severity;
  dependency_use: "runtime" | "development" | "unknown";
  subject: string;
  installed: string | null;
  brought_in_by: string | null;
  exposed_at: string | null;
  target: {
    version: string | null;
    later_than: string | null;
    source: "reported_fix" | "outside_affected_range";
    is_major: boolean | null;
  } | null;
  without_target: number;
  advisories: string[];
  places: string[];
  findings: string[];
};

export type CoverageRow = {
  category: Category;
  tool: string | null;
  scope: string | null;
  state: CheckState;
  scope_state: CheckState | null;
  data_freshness: "current" | "stale" | "unknown" | null;
  detail: string | null;
  at: string | null;
  is_old: boolean;
};

export type SecurityFinding = {
  id: string;
  review_key: string;
  category: Category;
  tool: string;
  severity: Severity;
  rule: string;
  title: string;
  package: string | null;
  installed: string | null;
  affected: string | null;
  fixes: string[];
  advisories: string[];
  use: "runtime" | "development" | "unknown";
  brought_in_by: string | null;
  place: string | null;
  reference: string | null;
  is_open: boolean;
  status: FindingStatus;
  reason: string | null;
  expires_at: string | null;
  change: string | null;
  first_reported: string | null;
};

export type SecurityIssue = SecurityFinding & { also_reported_by: string[] };

export type SecurityReport = {
  schema_version: number;
  checked_at: string | null;
  revision: string | null;
  has_uncommitted_changes: boolean | null;
  summary: Partial<Record<Category | "total", Counts | null>>;
  set_aside: number;
  steps: SecurityStep[];
  coverage: CoverageRow[];
  findings: SecurityFinding[];
};

export type NetworkRequest =
  | { kind: "packages"; tool: string; names: number }
  | { kind: "source_rules"; tool: string }
  | { kind: "other"; text: string };
export type ScanGap = Pick<CoverageRow, "category" | "tool" | "state" | "detail">;
export type ScanPreview = { requests: NetworkRequest[]; tools: string[]; gaps: ScanGap[] };
export type ScanEvent = { kind: "started" | "finished"; tool: string };

export type Decision = "open" | "accepted_risk" | "false_positive";
export type Verdict = { finding: string; decision: Decision; reason: string; days: number | null };
