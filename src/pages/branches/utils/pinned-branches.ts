import { moveRepositoryKeys, readRecord, storedValue } from "@/core/preferences/stored-value";
import type { GitRef } from "@/core/types/git.types";

export type Pins = Record<string, string[]>;
export type PinnedRow = { ref: string; kind: "local" | "remote"; name: string; reference: GitRef | null };

const storageKey = "forktail.pinnedBranches";
const prefixes = { local: "refs/heads/", remote: "refs/remotes/" } as const;
export const pinRef = (kind: "local" | "remote", name: string) => `${prefixes[kind]}${name}`;
const isBranch = (ref: unknown): ref is string =>
  typeof ref === "string" && Object.values(prefixes).some((prefix) => ref.startsWith(prefix));

export const readPins = (raw: string | null): Pins =>
  Object.fromEntries(
    readRecord(raw).flatMap(([repository, refs]) => {
      const kept = Array.isArray(refs) ? [...new Set(refs.filter(isBranch))] : [];
      return kept.length ? [[repository, kept]] : [];
    }),
  );

function withPins(pins: Pins, repository: string, refs: string[]): Pins {
  const { [repository]: _, ...others } = pins;
  return refs.length ? { ...others, [repository]: refs } : others;
}

export function togglePin(pins: Pins, repository: string, ref: string): Pins {
  const refs = pins[repository] ?? [];
  return withPins(pins, repository, refs.includes(ref) ? refs.filter((item) => item !== ref) : [ref, ...refs]);
}

export function renamePin(pins: Pins, repository: string, from: string, to: string): Pins {
  const refs = pins[repository] ?? [];
  const old = pinRef("local", from);
  if (!refs.includes(old)) return pins;
  return withPins(pins, repository, [...new Set(refs.map((ref) => (ref === old ? pinRef("local", to) : ref)))]);
}

export const movePins = moveRepositoryKeys<string[]>;

export function pinnedRows(refs: string[], known: GitRef[]): PinnedRow[] {
  return refs.map((ref) => {
    const kind = ref.startsWith(prefixes.local) ? "local" : "remote";
    const name = ref.slice(prefixes[kind].length);
    return { ref, kind, name, reference: known.find((item) => item.kind === kind && item.name === name) ?? null };
  });
}

const store = storedValue(storageKey, readPins);
export const updatePins = store.update;
const nothing: string[] = [];
export const usePinnedBranches = (repository: string): string[] => store.use()[repository] ?? nothing;
