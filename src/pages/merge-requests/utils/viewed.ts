import type { GitLabTarget } from "@/core/gitlab/gitlab";

type Viewed = { head: string; files: string[] };
const limit = 100;

export const viewedKey = ({ instance }: Pick<GitLabTarget, "instance">, project: string, iid: number) =>
  `${instance}|${project}!${iid}`;

function readAll(raw: string | null): Record<string, Viewed> {
  try {
    const saved: unknown = JSON.parse(raw ?? "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(([, entry]) => typeof entry?.head === "string" && Array.isArray(entry.files)) as [
        string,
        Viewed,
      ][],
    );
  } catch {
    return {};
  }
}

export function readViewed(raw: string | null, key: string, head: string): string[] {
  const entry = readAll(raw)[key];
  return entry?.head === head ? entry.files.filter((file) => typeof file === "string") : [];
}

export function toggleViewed(raw: string | null, key: string, head: string, file: string): string {
  const viewed = readViewed(raw, key, head);
  const files = viewed.includes(file) ? viewed.filter((entry) => entry !== file) : [...viewed, file];
  const others = Object.entries(readAll(raw)).filter(([entry]) => entry !== key);
  const entries = files.length ? [...others, [key, { head, files }] as const] : others;
  return JSON.stringify(Object.fromEntries(entries.slice(-limit)));
}

export const stepFile = <File extends { path: string }>(files: File[], current: string, step: number) =>
  files[files.findIndex(({ path }) => path === current) + step] ?? null;
