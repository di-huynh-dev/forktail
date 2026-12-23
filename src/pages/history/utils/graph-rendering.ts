import type { Worktree } from "@/core/git/worktrees";

// Commits and lines off the current branch stay in their own color, only slightly softer.
export const sideOpacity = 0.8;

export const colors = [
  "var(--lane-0)",
  "var(--lane-1)",
  "var(--lane-2)",
  "var(--lane-3)",
  "var(--lane-4)",
  "var(--lane-5)",
  "var(--lane-6)",
];

export const rowHeights = { regular: 36, compact: 30 };

export const overscanRows = 20,
  initialRows = 60;

export const autoMerge = /^Merge (branch|branches|remote-tracking branch|pull request|tag) /;

// Fits refresh and the gear, plus the hidden count while branches are hidden.
export const headerCapWidth = (hidden: boolean) => (hidden ? 112 : 64);

// The multi-select hint teaches once: after the first multi-selection it lives in the keyboard guide.
export const multiSelectKey = "forktail.multiSelectLearned";

export function readMultiSelectLearned() {
  try {
    return localStorage.getItem(multiSelectKey) === "1";
  } catch {
    return false;
  }
}

export const emptyHiddenBranches: string[] = [];

export const emptyWorktrees: Worktree[] = [];

export const emptyLitIds = new Set<string>();

export const fullDateFormats = new Map<string, Intl.DateTimeFormat>();

export function fullDateFormatFor(locale: string) {
  let format = fullDateFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
    fullDateFormats.set(locale, format);
  }
  return format;
}
