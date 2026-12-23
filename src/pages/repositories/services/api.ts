import { invoke, type Channel } from "@/libs/tauri/tauri-core";
import type { RepositoryStatus } from "@/core/types/git.types";
import type { Candidate, DestinationCheck } from "../types/repositories.types";
import type { CloneProgressEvent } from "../utils/clone-helpers";
import type { Repository } from "../utils/repository-session";

type CloneOptions = { branch: string | null; depth: number | null; recurseSubmodules: boolean };

const repositoriesApi = {
  open: (args: { path: string | null; defaultPath: string | null; language: string }): Promise<Repository | null> =>
    invoke("open_repository", args),
  init: (args: { parent: string; name: string; branch: string }): Promise<Repository> =>
    invoke("init_repository", args),
  clone: (args: {
    url: string;
    parent: string;
    name: string;
    options: CloneOptions;
    cloneId: string;
    onProgress: Channel<CloneProgressEvent>;
  }): Promise<Repository> => invoke("clone_repository", args),
  cancelClone: (args: { cloneId: string }): Promise<void> => invoke("cancel_clone", args),
  checkDestination: (args: { parent: string; name: string }): Promise<DestinationCheck> =>
    invoke("check_clone_destination", args),
  findRepositories: (args: { folder: string }): Promise<Candidate[]> => invoke("find_repositories", args),
  groupStatus: (args: { paths: string[] }): Promise<RepositoryStatus[]> => invoke("repository_group_status", args),
};

export default repositoriesApi;
