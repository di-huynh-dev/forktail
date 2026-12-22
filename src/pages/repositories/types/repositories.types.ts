export type GroupStatus = { path: string; branch: string | null; upstream: boolean; ahead: number; behind: number; changes: number; conflicts: number; error: string | null };
export type Candidate = { path: string; name: string };
export type DestinationCheck = {
  status: "available" | "exists" | "parentMissing" | "invalidName";
  resolvedPath: string | null;
};
