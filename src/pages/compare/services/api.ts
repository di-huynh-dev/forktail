import type { FileDiff } from "@/core/diff/diff";
import type { ChangedFile } from "@/core/git/worktree";
import { invoke } from "@/libs/tauri/tauri-core";
import type { BranchComparison } from "../types/compare.types";

const compareApi = {
  compare: (args: { path: string; base: string; compare: string }) =>
    invoke<BranchComparison>("repository_compare", args),
  files: (args: { path: string; from: string; to: string }) => invoke<ChangedFile[]>("repository_compare_files", args),
  diff: (args: { path: string; from: string; to: string; filePath: string; ignoreWhitespace: boolean }) =>
    invoke<FileDiff>("repository_compare_diff", args),
};
export default compareApi;
