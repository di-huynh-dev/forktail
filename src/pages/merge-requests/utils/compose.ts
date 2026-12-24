import { baseName, isCiPath, isLockfile, isMigrationPath } from "@/core/git/path-kinds";
import { resolveMapping, stageOf, type ProjectProfile } from "@/core/environments/project-profiles";
import type { HostTarget } from "@/core/hosting/hosting";
import { encodedPath, trustedUrl } from "@/core/links/web-url";
import type { ComposeOpen, LocalBranch, Preview, PreviewFile, ServerBranch } from "../types/compose.types";
import type { InboxProject, MergeRequestCommit } from "../types/merge-requests.types";

const listedCommits = 50;

export type SuggestedTarget = { branch: string; confirm: boolean };

export function suggestTarget(
  profile: ProjectProfile | null,
  branches: ServerBranch[],
  source: string,
): SuggestedTarget | null {
  const names = branches.map(({ name }) => name);
  const { automatic } = resolveMapping(names, profile ?? {});
  const development = profile?.development ?? automatic.development;
  const staging = profile?.staging ?? automatic.staging;
  const production = profile?.production ?? automatic.production;
  if (source === production) return null;
  const next = source === staging ? production : source === development ? staging : development;
  if (next && next !== source && names.includes(next)) return { branch: next, confirm: false };
  const fallback = branches.find((branch) => branch.default)?.name;
  return fallback && fallback !== source ? { branch: fallback, confirm: true } : null;
}

export function suggestTitle(
  source: string,
  target: string,
  commits: MergeRequestCommit[],
  profile: ProjectProfile | null,
) {
  if (stageOf(profile, source)) return `Merge ${source} into ${target}`;
  if (commits.length === 1) return commits[0].title;
  const words = source
    .slice(source.lastIndexOf("/") + 1)
    .replace(/[-_]+/g, " ")
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function describeCommits(commits: MergeRequestCommit[]) {
  const lines = commits.slice(0, listedCommits).map(({ title }) => `- ${title}`);
  if (commits.length > listedCommits) lines.push(`- … and ${commits.length - listedCommits} more commits`);
  return `## Summary\n\n${lines.join("\n")}\n\n## Testing\n\n- [ ] Not tested yet\n`;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function changesVersion({ path, patch }: PreviewFile, keys: string[]) {
  if (/^version(\.txt)?$/i.test(baseName(path))) return true;
  const names = ["version", ...keys].map(escaped).join("|");
  return new RegExp(`^[+-]\\s*(?:<|["']|export\\s+)?(?:${names})["']?\\s*[:=>]`, "m").test(patch ?? "");
}

export type RiskGroup = { group: "env" | "migrations" | "lockfiles" | "ci" | "version"; paths: string[] };

export function riskGroups(files: PreviewFile[], versionKeys: string[]): RiskGroup[] {
  const rules: [RiskGroup["group"], (file: PreviewFile) => boolean][] = [
    ["env", ({ path }) => baseName(path).startsWith(".env")],
    ["migrations", ({ path }) => isMigrationPath(path)],
    ["lockfiles", ({ path }) => isLockfile(path)],
    ["ci", ({ path }) => isCiPath(path)],
    ["version", (file) => changesVersion(file, versionKeys)],
  ];
  return rules.flatMap(([group, matches]) => {
    const paths = files.filter(matches).map(({ path }) => path);
    return paths.length ? [{ group, paths }] : [];
  });
}

export const versionKeysOf = (profile: ProjectProfile | null) =>
  [profile?.developmentKey, profile?.stagingKey, profile?.productionKey].filter((key): key is string => !!key);

export const isPickedPair = (profile: ProjectProfile | null, source: string, target: string) =>
  profile?.stagingMode === "pick" &&
  stageOf(profile, source) === "development" &&
  stageOf(profile, target) === "staging";

export type ComposeBlock =
  | "chooseSource"
  | "chooseTarget"
  | "sameBranch"
  | "pick"
  | "loading"
  | "existing"
  | "unavailable"
  | "identical"
  | "diverged"
  | "title";

const isDiverged = (local: LocalBranch | null) => !!local?.ahead && local.behind !== 0;

export function composeBlock({
  source,
  target,
  profile,
  preview,
  local,
  useServer,
  title,
}: {
  source: string | null;
  target: string | null;
  profile: ProjectProfile | null;
  preview: Preview | null;
  local: LocalBranch | null;
  useServer: boolean;
  title: string;
}): ComposeBlock | null {
  if (!source) return "chooseSource";
  if (!target) return "chooseTarget";
  if (source === target) return "sameBranch";
  if (isPickedPair(profile, source, target)) return "pick";
  if (!preview) return "loading";
  if (preview.existing.length) return "existing";
  const { comparison } = preview;
  if (!comparison) return "unavailable";
  if (comparison.identical) return "identical";
  if (!comparison.files.length) return "unavailable";
  if (isDiverged(local) && !useServer) return "diverged";
  return title.trim() ? null : "title";
}

export type ComposeWarning = { key: string; count?: number; branch?: string; paths?: string[] };

export function composeWarnings(
  { source, target, comparison, pipeline }: Preview,
  profile: ProjectProfile | null,
  local: LocalBranch | null,
): ComposeWarning[] {
  const warnings: ComposeWarning[] = [];
  const add = (name: string, values: Omit<ComposeWarning, "key"> = {}) =>
    warnings.push({ key: `mergeRequests.compose.warning.${name}`, ...values });
  if (local?.ahead && !isDiverged(local)) add("unpushed", { count: local.ahead, branch: source.name });
  if (comparison?.targetOnly.length) add("targetOnly", { count: comparison.targetOnly.length, branch: target.name });
  if (comparison?.partial) add("partial");
  if (target.protected) add("protected", { branch: target.name });
  if (pipeline?.status === "failed") add("pipelineFailed", { branch: source.name });
  for (const { group, paths } of riskGroups(comparison?.files ?? [], versionKeysOf(profile)))
    add(`risk.${group}`, { count: paths.length, paths });
  return warnings;
}

export function lineTotals(files: PreviewFile[]): { added: number; removed: number } | null {
  const counted = files.filter(({ binary }) => !binary);
  if (counted.some(({ added, removed }) => added === null || removed === null)) return null;
  return {
    added: counted.reduce((sum, file) => sum + (file.added ?? 0), 0),
    removed: counted.reduce((sum, file) => sum + (file.removed ?? 0), 0),
  };
}

export function compareUrl(
  { project, source, target }: Preview,
  { provider, instance }: Pick<HostTarget, "provider" | "instance">,
) {
  const [page, encode] =
    provider === "github" ? (["compare", encodedPath] as const) : (["-/compare", encodeURIComponent] as const);
  const pair = `${encode(target.name)}...${encode(source.name)}`;
  return trustedUrl(`${project.web_url.replace(/\/+$/, "")}/${page}/${pair}`, instance);
}

export function opensInApp(projects: InboxProject[], { target, project }: Pick<ComposeOpen, "target" | "project">) {
  const shown = projects.find(({ clones }) => clones.includes(target.path));
  if (!shown || shown.target.instance !== target.instance) return false;
  const prefix = new URL(target.instance).pathname.replace(/^\/|\/$/g, "");
  const same = (other: string) => shown.project.toLowerCase() === other.toLowerCase();
  return same(project) || (!!prefix && same(`${prefix}/${project}`));
}
