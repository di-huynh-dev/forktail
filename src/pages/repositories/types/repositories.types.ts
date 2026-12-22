export type GroupStatus = {
  path: string;
  branch: string | null;
  upstream: boolean;
  ahead: number;
  behind: number;
  changes: number;
  conflicts: number;
  error: string | null;
};
export type Candidate = { path: string; name: string };
export type DestinationCheck = {
  status: "available" | "exists" | "parentMissing" | "invalidName";
  resolvedPath: string | null;
};

export type CloneDraft = {
  url: string;
  parent: string;
  name: string;
  branch: string;
  shallow: boolean;
  recurseSubmodules: boolean;
  initBranch: string;
};

export type StartCloneParams = {
  url: string;
  parent: string;
  name: string;
  branch?: string;
  depth?: number;
  recurseSubmodules: boolean;
};
