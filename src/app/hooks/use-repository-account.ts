import { type RefObject, useEffect, useRef, useState } from "react";
import type { GitAccount, RepositoryGitAccount } from "@/pages/settings/utils/git-accounts";
import { showToast } from "@/core/components/feedback/Toasts";
import settingsApi from "@/pages/settings/services/api";
import { useI18n } from "@/core/i18n/i18n";

export function useRepositoryAccount({
  operation,
  repositoryPath,
  onAccountStateChange,
  refreshRevision,
  gitAccounts,
  setOperationBusy,
  onRefresh,
}: {
  operation: RefObject<boolean>;
  repositoryPath: string;
  onAccountStateChange: ((path: string, account: RepositoryGitAccount) => void) | undefined;
  refreshRevision: number;
  gitAccounts: GitAccount[];
  setOperationBusy: (value: boolean) => void;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  const [gitAccount, setGitAccount] = useState<RepositoryGitAccount | null>(null);
  const [accountFeedback, setAccountFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const accountRequest = useRef(0);
  useEffect(() => {
    if (!accountFeedback) return;
    showToast(
      accountFeedback.error
        ? { error: true, title: t("accounts.notAppliedTitle"), text: accountFeedback.text }
        : { text: accountFeedback.text },
    );
    setAccountFeedback(null);
  }, [accountFeedback, t]);
  useEffect(() => {
    if (operation.current) return;
    const request = ++accountRequest.current;
    settingsApi
      .repositoryAccount({ path: repositoryPath })
      .then((account) => {
        if (accountRequest.current === request) {
          setGitAccount(account);
          onAccountStateChange?.(repositoryPath, account);
        }
      })
      .catch((error) => {
        if (accountRequest.current === request) setAccountFeedback({ error: true, text: String(error) });
      });
    return () => {
      ++accountRequest.current;
    };
  }, [repositoryPath, refreshRevision, onAccountStateChange]);
  async function selectGitAccount(id: string) {
    if (operation.current) return;
    const account = gitAccounts.find((entry) => entry.id === id);
    if (id && !account) return;
    ++accountRequest.current;
    operation.current = true;
    setOperationBusy(true);
    setAccountFeedback(null);
    try {
      await settingsApi.applyAccount({ path: repositoryPath, account: account ?? null });
      const current = await settingsApi.repositoryAccount({ path: repositoryPath });
      setGitAccount(current);
      onAccountStateChange?.(repositoryPath, current);
      showToast({ text: t("accounts.applied") });
    } catch (error) {
      setAccountFeedback({ error: true, text: String(error) });
    } finally {
      operation.current = false;
      setOperationBusy(false);
      onRefresh();
    }
  }
  return { gitAccount, selectGitAccount };
}
