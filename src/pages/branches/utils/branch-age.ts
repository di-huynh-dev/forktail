import { formatRelativeTime } from "@/core/utils/relative-time";

export type BranchSort = "name" | "recent";

const units = [
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
] as const;
const formats = new Map<string, Intl.NumberFormat>();
function compactAge(seconds: number, locale: string): string | null {
  const found = units.find(([, size]) => seconds >= size);
  if (!found || seconds >= 7 * 86400) return null;
  const [unit, size] = found;
  const key = `${locale}:${unit}`;
  let format = formats.get(key);
  if (!format)
    formats.set(key, (format = new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "narrow" })));
  return format.format(Math.round(seconds / size));
}

export function branchAge(committedAt: number | undefined, locale: string, now = Date.now()) {
  if (committedAt === undefined || !Number.isFinite(committedAt)) return null;
  const time = committedAt * 1000;
  const day = { day: "numeric", month: "short", year: "numeric" } as const;
  return {
    label:
      time - now > 60_000
        ? new Date(time).toLocaleDateString(locale, day)
        : (compactAge((now - time) / 1000, locale) ?? formatRelativeTime(Math.min(time, now), locale, now)),
    date: new Date(time).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
  };
}

export function sortBranches<T extends { name: string; committedAt?: number }>(refs: T[], sort: BranchSort): T[] {
  if (sort === "name") return refs;
  return [...refs].sort(
    (a, b) => (b.committedAt ?? -Infinity) - (a.committedAt ?? -Infinity) || (a.name < b.name ? -1 : 1),
  );
}
