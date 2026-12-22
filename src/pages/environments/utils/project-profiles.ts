export type ProjectProfiles = Record<string, { production: string }>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function readProjectProfiles(raw: string | null): ProjectProfiles {
  let saved: unknown = null;
  try {
    saved = JSON.parse(raw ?? "null");
  } catch {
    return {};
  }
  if (!isRecord(saved) || !isRecord(saved.profiles)) return {};
  return Object.fromEntries(
    Object.entries(saved.profiles).flatMap(([path, profile]) =>
      isRecord(profile) && typeof profile.production === "string" && profile.production.trim()
        ? [[path, { production: profile.production }]]
        : [],
    ),
  );
}

export const writeProjectProfiles = (profiles: ProjectProfiles) => JSON.stringify({ version: 1, profiles });

export const productionOf = (profiles: ProjectProfiles, path: string) =>
  Object.prototype.hasOwnProperty.call(profiles, path) ? profiles[path].production : null;

export const saveProductionBranch = (profiles: ProjectProfiles, path: string, production: string): ProjectProfiles => ({
  ...profiles,
  [path]: { production },
});
