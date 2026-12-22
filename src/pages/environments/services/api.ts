import { invoke } from "@/libs/tauri/tauri-core";
import type { Comparison, EnvironmentCommit, EnvironmentStatus } from "../types/environments.types";

const environmentsApi = {
  status: (args: { path: string; production: string | null }): Promise<EnvironmentStatus> =>
    invoke("repository_environments", args),
  commits: (args: { path: string; production: string | null; comparison: Comparison }): Promise<EnvironmentCommit[]> =>
    invoke("repository_environment_commits", args),
};

export default environmentsApi;
