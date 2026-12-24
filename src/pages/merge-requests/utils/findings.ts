import type { CheckId, Finding, Level, MachineFinding, MachineReport } from "../types/review.types";

const checkLevels: Record<CheckId, Level> = {
  any: "must",
  tsIgnore: "must",
  console: "must",
  axios: "must",
  secret: "must",
  commits: "should",
};

export const levels: Level[] = ["must", "should", "hint"];
export const checkIds = Object.keys(checkLevels) as CheckId[];
export const isCheckId = (value: unknown): value is CheckId => checkIds.includes(value as CheckId);

export function machineFindings({ findings, commits }: MachineReport, off: CheckId[]): MachineFinding[] {
  const found = findings.flatMap(({ check, path, line, code }): MachineFinding[] =>
    isCheckId(check)
      ? [
          {
            id: `machine:${check}:${path}:${line}`,
            source: "machine",
            level: checkLevels[check],
            check,
            path,
            line,
            code,
            commits: [],
          },
        ]
      : [],
  );
  if (commits.length)
    found.push({
      id: "machine:commits",
      source: "machine",
      level: checkLevels.commits,
      check: "commits",
      path: null,
      line: null,
      code: "",
      commits,
    });
  return found.filter(({ check }) => !off.includes(check));
}

export function countByLevel(findings: Finding[]): Record<"all" | Level, number> {
  const count = (level: Level) => findings.filter((finding) => finding.level === level).length;
  return { all: findings.length, must: count("must"), should: count("should"), hint: count("hint") };
}
