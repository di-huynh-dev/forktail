import { invoke } from "@/libs/tauri/tauri-core";
import type { Comparison, EnvironmentCommit, EnvironmentStatus } from "../types/environments.types";

import type { ProfileHints, ProjectProfile } from "@/core/environments/project-profiles";

export type RemoteBranches = { name: string; branches: string[] };
const environmentsApi = {
  hints: (path: string, profile: ProjectProfile): Promise<ProfileHints> =>
    invoke("repository_environment_hints", { path, profile }),
  options: (path: string): Promise<RemoteBranches[]> => invoke("repository_environment_options", { path }),
  status: (args: { path: string; profile: ProjectProfile | null }): Promise<EnvironmentStatus> =>
    invoke("repository_environments", args),
  commits: (args: {
    path: string;
    profile: ProjectProfile | null;
    comparison: Comparison;
  }): Promise<EnvironmentCommit[]> => invoke("repository_environment_commits", args),
};

export default environmentsApi;
