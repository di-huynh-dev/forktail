import type {
  Category,
  CoverageRow,
  ScanEvent,
  SecurityFinding,
  SecurityIssue,
  SecurityReport,
  SecurityStep,
  Severity,
} from "../types/security.types";

export const severities: Severity[] = ["critical", "high", "medium", "low", "info", "unknown"];
export const mainAreas: Category[] = ["dependencies", "source_security", "secrets", "infrastructure", "container"];

export type CoverageLabel = CoverageRow["state"] | "outdated" | "age_unknown";

export function coverageLabel(row: CoverageRow): CoverageLabel {
  if (row.scope_state) return row.scope_state;
  if (row.state === "failed" || row.state === "not_scanned") return row.state;
  if (row.is_old || row.data_freshness === "stale") return "outdated";
  if (row.data_freshness === "unknown") return "age_unknown";
  return row.state;
}

const settled: CoverageLabel[] = ["checked", "nothing_to_check", "excluded", "not_evaluated"];
export const isGap = (row: CoverageRow) => !settled.includes(coverageLabel(row));

export function areaCoverage(report: SecurityReport, area: Category): CoverageLabel {
  const labels = report.coverage.filter((row) => row.category === area).map(coverageLabel);
  if (!labels.length) return report.summary[area] ? "unconfirmed" : "not_scanned";
  const missing = labels.filter((label) => !settled.includes(label));
  if (!missing.length) return labels.find((label) => label === "checked") ?? labels[0];
  return missing.length === labels.length && missing.every((label) => label === missing[0]) ? missing[0] : "incomplete";
}

export const areasOf = (report: SecurityReport) => [
  ...mainAreas,
  ...(["code_quality", "unknown"] as Category[]).filter(
    (area) => report.summary[area] || report.coverage.some((row) => row.category === area),
  ),
];

export const uncheckedAreas = (report: SecurityReport) =>
  areasOf(report).filter((area) => ["not_scanned", "failed"].includes(areaCoverage(report, area)));

const bySeverity = (a: SecurityFinding, b: SecurityFinding) =>
  severities.indexOf(a.severity) - severities.indexOf(b.severity);

function groupFindings(findings: SecurityFinding[]): SecurityFinding[][] {
  const groups = new Map<string, SecurityFinding[]>();
  for (const finding of findings) {
    const key = finding.review_key ?? finding.id;
    const group = groups.get(key);
    if (group) group.push(finding);
    else groups.set(key, [finding]);
  }
  return [...groups.values()].map((group) =>
    group.sort((a, b) => Number(b.is_open) - Number(a.is_open) || bySeverity(a, b)),
  );
}

export const openCount = (report: Pick<SecurityReport, "findings">) =>
  groupFindings(report.findings).filter(([shown]) => shown.is_open).length;

export function countInStep(step: SecurityStep, findings: SecurityFinding[]): number {
  const keys = new Map(findings.map((finding) => [finding.id, finding.review_key]));
  return new Set(step.findings.map((id) => keys.get(id) ?? id)).size;
}

export type IssueFilter = {
  query: string;
  severity: Severity | "";
  category: Category | "";
  show: "open" | "set_aside" | "all";
  step: string[] | null;
};
export const noFilter: IssueFilter = { query: "", severity: "", category: "", show: "open", step: null };

export function filterFindings(findings: SecurityFinding[], filter: IssueFilter): SecurityIssue[] {
  const query = filter.query.trim().toLowerCase();
  const step = filter.step && new Set(filter.step);
  return groupFindings(findings)
    .filter(
      ([finding, ...others]) =>
        (filter.show === "all" || finding.is_open === (filter.show === "open")) &&
        (!filter.severity || finding.severity === filter.severity) &&
        (!filter.category || finding.category === filter.category) &&
        (!step || [finding, ...others].some(({ id }) => step.has(id))) &&
        (!query ||
          [finding, ...others]
            .flatMap((each) => [
              each.title,
              each.package,
              each.rule,
              each.place,
              each.brought_in_by,
              ...each.advisories,
            ])
            .join("\n")
            .toLowerCase()
            .includes(query)),
    )
    .map(([finding, ...others]) => ({
      ...finding,
      also_reported_by: [...new Set(others.map(({ tool }) => tool))].filter((tool) => tool !== finding.tool),
    }))
    .sort(bySeverity);
}

export type Phrase = { key: string; values?: Record<string, string | number> };

export function stepTitle(step: SecurityStep): Phrase {
  const subject = [step.subject, step.installed].filter(Boolean).join(" ");
  if (step.kind === "remove_secret") return { key: "security.step.removeSecret", values: { subject } };
  if (step.kind === "check_public_key") return { key: "security.step.checkPublicKey", values: { subject } };
  if (step.kind === "review_result") return { key: "security.step.review", values: { subject } };
  if (step.target?.version) return { key: "security.step.update", values: { subject, version: step.target.version } };
  if (step.target?.later_than)
    return { key: "security.step.updateLater", values: { subject, version: step.target.later_than } };
  return { key: "security.step.replace", values: { subject } };
}

export function stepNotes(step: SecurityStep): Phrase[] {
  const notes: Phrase[] = [];
  if (step.dependency_use !== "unknown") notes.push({ key: `security.use.${step.dependency_use}` });
  if (step.brought_in_by && step.brought_in_by !== step.subject)
    notes.push({ key: "security.broughtInBy", values: { name: step.brought_in_by } });
  if (step.exposed_at) notes.push({ key: "security.step.exposed", values: { place: step.exposed_at } });
  if (step.target?.is_major) notes.push({ key: "security.step.major" });
  if (step.target?.source === "outside_affected_range") notes.push({ key: "security.step.inferred" });
  if (step.kind === "update_package" && step.without_target > 0)
    notes.push({ key: "security.step.withoutFix", values: { count: step.without_target } });
  if (step.kind === "remove_secret") notes.push({ key: "security.step.revoke" });
  if (step.kind === "check_public_key") notes.push({ key: "security.step.publicKey" });
  return notes;
}

export type ToolProgress = { tool: string; done: boolean };

export function addProgress(progress: ToolProgress[], { kind, tool }: ScanEvent): ToolProgress[] {
  if (kind === "started") return [...progress, { tool, done: false }];
  const index = progress.findIndex((entry) => entry.tool === tool && !entry.done);
  return progress.map((entry, at) => (at === index ? { ...entry, done: true } : entry));
}

export const splitDetail = (detail: string) => detail.split(". ").filter(Boolean);

export function advisoryUrl(reference: string | null): string | null {
  return reference?.startsWith("https://github.com/") ? reference : null;
}
