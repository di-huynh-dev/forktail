import { invoke } from "@/libs/tauri/tauri-core";
import type { AiProvider } from "@/core/preferences/git-preferences";
import type { AiModel, StoredCredential } from "../types/settings.types";
import type { GitAccount, RepositoryGitAccount } from "../utils/git-accounts";

const settingsApi = {
  repositoryAccount: (args: { path: string }): Promise<RepositoryGitAccount> => invoke("repository_git_account", args),
  applyAccount: (args: { path: string; account: GitAccount | null }): Promise<void> =>
    invoke("repository_apply_git_account", args),
  selectSshKey: (args: { language: string }): Promise<string | null> => invoke("select_ssh_key", args),
  credentials: (args: { paths: string[] }): Promise<StoredCredential[]> => invoke("git_credentials_list", args),
  verifyCredential: (args: { origin: string; paths: string[] }): Promise<void> =>
    invoke("git_credentials_verify", args),
  removeCredential: (args: { origin: string; username: string | null }): Promise<void> =>
    invoke("git_credentials_remove", args),
  updateCredential: (args: {
    origin: string;
    previous: string | null;
    username: string;
    password: string;
  }): Promise<void> => invoke("git_credentials_update", args),
  saveCredential: (args: { origin: string; username: string; password: string; remember: boolean }): Promise<void> =>
    invoke("git_credentials_save", args),
  aiModels: (args: { provider: AiProvider }): Promise<AiModel[]> => invoke("ai_models", args),
  openRouterKeyStatus: (): Promise<{ configured: boolean; fromEnvironment: boolean }> =>
    invoke("ai_openrouter_key_status"),
  setOpenRouterKey: (args: { key: string }): Promise<void> => invoke("ai_set_openrouter_key", args),
  clearOpenRouterKey: (): Promise<void> => invoke("ai_clear_openrouter_key"),
  explanationCacheInfo: (): Promise<{ entries: number; bytes: number }> => invoke("commit_explanation_cache_info"),
  clearExplanationCache: (): Promise<number> => invoke("clear_commit_explanation_cache"),
};

export default settingsApi;
