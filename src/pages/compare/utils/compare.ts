import type { GitRef } from "@/core/types/git.types";
import type { BranchComparison, CompareMode, CompareStart } from "../types/compare.types";

const fullRef = ({ kind, name }: Pick<GitRef, "kind" | "name">) =>
  kind === "local" ? `refs/heads/${name}` : `refs/remotes/${name}`;
export const shortRef = (ref: string) => ref.replace(/^refs\/(heads|remotes)\//, "");
export const isRemoteRef = (ref: string) => ref.startsWith("refs/remotes/");

export const branchChoices = (refs: GitRef[]) =>
  refs
    .filter(({ kind, name }) => kind === "local" || (kind === "remote" && !name.endsWith("/HEAD")))
    .map((ref) => fullRef(ref));

export function defaultCompare(refs: GitRef[], base: string): string {
  const upstream = refs.find((ref) => ref.kind === "local" && fullRef(ref) === base)?.upstream;
  const known = refs.some(({ kind, name }) => kind === "remote" && name === upstream);
  return upstream && known ? `refs/remotes/${upstream}` : "";
}

export function compareRange({ base, compare, mergeBase }: BranchComparison, mode: CompareMode) {
  const from = mode === "tips" ? base : mergeBase;
  return from ? { from, to: compare } : null;
}

export function hasMoved(shown: BranchComparison, { base, compare }: CompareStart, refs: GitRef[]): boolean {
  const target = (wanted: string) =>
    refs.find((ref) =>
      wanted === "HEAD"
        ? ref.kind === "head"
        : (ref.kind === "local" || ref.kind === "remote") && fullRef(ref) === wanted,
    )?.target;
  return target(base) !== shown.base || target(compare) !== shown.compare;
}

export function comparisonNote({ mergeBase, shallow, identical, compareOnly }: BranchComparison) {
  if (!mergeBase) return shallow ? "shallow" : "unrelated";
  if (identical) return compareOnly ? "squashed" : "identical";
  return shallow ? "incomplete" : null;
}
