export const stages = ["development", "staging", "production"] as const;
const profileFields = [
  "remote",
  ...stages,
  "stagingMode",
  ...stages.map((stage) => `${stage}Key` as const),
  ...stages.map((stage) => `${stage}Deploy` as const),
] as const;
export type BranchHint = { versionKey: string | null; deployment: "branch" | "tag" | null };
export type ProfileHints = {
  production: string | null;
  stagingMode: "merge" | "pick" | null;
  development: BranchHint | null;
  staging: BranchHint | null;
  live: BranchHint | null;
};

export type ProjectProfile = Partial<Record<(typeof profileFields)[number], string>>;
export type ProjectProfiles = Record<string, ProjectProfile>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function readProjectProfiles(raw: string | null): ProjectProfiles {
  let saved: unknown;
  try {
    saved = JSON.parse(raw ?? "null");
  } catch {
    return {};
  }
  if (!isRecord(saved) || !isRecord(saved.profiles)) return {};
  return Object.fromEntries(
    Object.entries(saved.profiles).flatMap(([path, profile]) => {
      if (!isRecord(profile)) return [];
      const entries = profileFields.flatMap((field) => {
        const value = profile[field];
        return typeof value === "string" && value.trim() ? [[field, value]] : [];
      });
      return entries.length ? [[path, Object.fromEntries(entries)]] : [];
    }),
  );
}
export const projectProfilesKey = "forktail.projectProfiles";
export function loadProjectProfiles(): ProjectProfiles {
  try {
    return readProjectProfiles(localStorage.getItem(projectProfilesKey));
  } catch {
    return {};
  }
}
export const writeProjectProfiles = (profiles: ProjectProfiles) => JSON.stringify({ version: 2, profiles });
export const profileOf = (profiles: ProjectProfiles, path: string): ProjectProfile | null =>
  Object.prototype.hasOwnProperty.call(profiles, path) ? profiles[path] : null;
export const productionOf = (profiles: ProjectProfiles, path: string) => profileOf(profiles, path)?.production ?? null;
export function updateProfile(profiles: ProjectProfiles, path: string, value: ProjectProfile | null) {
  const next = { ...profiles };
  if (value) next[path] = value;
  else delete next[path];
  return next;
}
export const saveProductionBranch = (profiles: ProjectProfiles, path: string, production: string) =>
  updateProfile(profiles, path, { ...profileOf(profiles, path), production });

const usualNames = { development: ["dev", "develop"], staging: ["staging"], production: ["main", "master"] };
export const stageOf = (profile: ProjectProfile | null, branch: string) =>
  stages.find((stage) => (profile?.[stage] ? profile[stage] === branch : usualNames[stage].includes(branch))) ?? null;

export function resolveMapping(branches: string[], profile: ProjectProfile) {
  const production = ["main", "master"].filter((name) => branches.includes(name));
  const automatic = {
    development: ["dev", "develop"].find((name) => branches.includes(name)),
    staging: branches.includes("staging") ? "staging" : undefined,
    production: production.length === 1 ? production[0] : undefined,
  };
  const selected = [
    profile.development ?? automatic.development,
    profile.staging ?? automatic.staging,
    profile.production ?? automatic.production,
  ].filter((item): item is string => !!item);
  return {
    automatic,
    duplicate: new Set(selected).size !== selected.length,
    missing: selected.some((name) => !branches.includes(name)),
  };
}

export function applyHints(draft: ProjectProfile, hints: ProfileHints): ProjectProfile {
  const result = { ...draft };
  if (hints.production && !draft.production) result.production = hints.production;
  if (hints.stagingMode && !draft.stagingMode) result.stagingMode = hints.stagingMode;
  for (const stage of stages) {
    const hint = stage === "production" ? hints.live : hints[stage];
    const key = `${stage}Key` as const;
    const deploy = `${stage}Deploy` as const;
    if (hint?.versionKey && !draft[key]) result[key] = hint.versionKey;
    if (hint?.deployment && !draft[deploy]) result[deploy] = hint.deployment;
  }
  return result;
}
