export type ComparedCommit = { id: string; subject: string; author: string; timestamp: number };
export type BranchComparison = {
  base: string;
  compare: string;
  mergeBase: string | null;
  shallow: boolean;
  identical: boolean;
  baseOnly: number;
  compareOnly: number;
  baseCommits: ComparedCommit[];
  compareCommits: ComparedCommit[];
};
export type CompareMode = "introduced" | "tips";
export type CompareStart = { base: string; compare: string };
