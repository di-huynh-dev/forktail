import type { LastFetch } from "@/core/types/git.types";

export type Comparison = "pendingStaging" | "pendingProduction" | "missingInDevelopment";
export type EnvironmentStatus = Record<Comparison, number | null> & {
  remote: string;
  shallow: boolean;
  development: string | null;
  staging: string | null;
  production: string | null;
  productionChoices: string[];
  lastFetch: LastFetch | null;
};
export type EnvironmentCommit = { id: string; subject: string; author: string; timestamp: number };
export type EnvironmentRepository = { path: string; name: string };
export type EnvironmentRow = {
  status: EnvironmentStatus | null;
  loading: boolean;
  error: string | null;
  fetchError: string | null;
};
export type EnvironmentDetail = {
  path: string;
  comparison: Comparison;
  commits: EnvironmentCommit[] | null;
  error: string | null;
};
export type WaitingRequests = Record<string, { iid: number; title: string; source?: string | null; target?: string }[]>;
export type Promotion = { remote: string; source?: string; target: string };
