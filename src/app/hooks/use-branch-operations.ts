import { type Dispatch, type RefObject, type SetStateAction, useState } from "react";
import type { BranchWorktree } from "@/pages/branches/types/branches.types";
import branchesApi from "@/pages/branches/services/api";
import type { GitRef, History, ResetMode } from "@/core/types/git.types";
import { showToast } from "@/core/components/feedback/Toasts";
import { requestUndo } from "@/core/components/undo/UndoControls";
import { blockedByLocalChanges, type BlockedCheckout } from "@/pages/branches/components/CheckoutStashDialog";
import gitApi from "@/core/services/git.api";
import { useI18n } from "@/core/i18n/i18n";
import type useCommitOperation from "@/pages/history/components/CommitOperationControls";

export function useBranchOperations({
  repositoryPath,
  operation,
  mutating,
  bare,
  commitOperation,
  setOperationBusy,
  showWorktree,
  onRefresh,
  history,
  autoPrune,
  setBackgroundFetchError,
}: {
  repositoryPath: string;
  operation: RefObject<boolean>;
  mutating: boolean;
  bare: boolean;
  commitOperation: ReturnType<typeof useCommitOperation>;
  setOperationBusy: (value: boolean) => void;
  showWorktree: () => void;
  onRefresh: () => void;
  history: History | null;
  autoPrune: boolean;
  setBackgroundFetchError: Dispatch<SetStateAction<string | null>>;
}) {
  const { t, message } = useI18n();
  const [heldBranch, setHeldBranch] = useState<{ name: string; worktree: BranchWorktree } | null>(null);
  // Git refuses a branch that another worktree has checked out; finding which one turns its error into a choice.
  const findBranchWorktree = (name: string) => branchesApi.worktreeOf({ path: repositoryPath, name }).catch(() => null);
  async function checkoutReference(reference: GitRef) {
    if (operation.current || mutating || bare || commitOperation.disabled || reference.current) return;
    operation.current = true;
    setOperationBusy(true);
    try {
      // A remote branch checks out as the local branch the backend picked, which may carry the remote's name.
      const result = await branchesApi.run({
        path: repositoryPath,
        action: "checkout",
        kind: reference.kind,
        name: reference.name,
        newName: "",
      });
      showWorktree();
      showToast({
        text: t("repository.checkoutNamed", { name: result.branch ?? reference.name }),
        action: { label: "undo.undo", run: () => requestUndo(repositoryPath, "checkout") },
      });
    } catch (error) {
      if (blockedByLocalChanges(error)) {
        setBlockedCheckout({
          label: reference.name,
          request: { action: "checkout", kind: reference.kind, name: reference.name, newName: "" },
        });
        return;
      }
      const worktree = reference.kind === "local" ? await findBranchWorktree(reference.name) : null;
      if (worktree) setHeldBranch({ name: reference.name, worktree });
      else showToast({ text: message(String(error)), error: true });
    } finally {
      operation.current = false;
      setOperationBusy(false);
      onRefresh();
    }
  }
  const [blockedCheckout, setBlockedCheckout] = useState<BlockedCheckout | null>(null);
  // Stashes everything, checks out, and pops the stash back on the target when asked; a failed checkout gets the changes back.
  async function stashAndCheckout(reapply: boolean) {
    if (!blockedCheckout || operation.current) return;
    const { label, request } = blockedCheckout;
    operation.current = true;
    setOperationBusy(true);
    try {
      const listStashes = () => branchesApi.stashes({ path: repositoryPath });
      const before = new Set((await listStashes()).map((entry) => entry.id));
      await gitApi.createStash({
        path: repositoryPath,
        message: t("branch.stash.message", { name: label }),
        paths: null,
      });
      const id = (await listStashes()).find((entry) => !before.has(entry.id))?.id;
      try {
        await branchesApi.run({ path: repositoryPath, ...request });
      } catch (error) {
        if (id) await branchesApi.stashAction({ path: repositoryPath, id, action: "pop" }).catch(() => undefined);
        throw error;
      }
      setBlockedCheckout(null);
      showWorktree();
      if (reapply && id) {
        const { conflicts } = await branchesApi.stashAction({ path: repositoryPath, id, action: "pop" });
        showToast({
          text: t(conflicts ? "branch.stash.conflicts" : "branch.stash.reapplied", { name: label }),
          error: conflicts,
        });
      } else showToast({ text: t("branch.stash.kept", { name: label }) });
    } catch (error) {
      setBlockedCheckout(null);
      showToast({ text: message(String(error)), error: true });
    } finally {
      operation.current = false;
      setOperationBusy(false);
      onRefresh();
    }
  }
  async function resolveHeldBranch(choice: "detach" | "prune") {
    if (!heldBranch || operation.current) return;
    const { name, worktree } = heldBranch;
    operation.current = true;
    setOperationBusy(true);
    try {
      if (choice === "prune") await branchesApi.pruneWorktrees({ path: repositoryPath });
      await branchesApi.run(
        choice === "prune"
          ? { path: repositoryPath, action: "checkout", kind: "local", name, newName: "" }
          : { path: repositoryPath, action: "checkout", kind: "commit", name: worktree.head, newName: "" },
      );
      setHeldBranch(null);
      showWorktree();
      showToast({
        text: t("repository.checkoutNamed", { name: choice === "prune" ? name : worktree.head.slice(0, 7) }),
      });
    } catch (error) {
      setHeldBranch(null);
      showToast({ text: message(String(error)), error: true });
    } finally {
      operation.current = false;
      setOperationBusy(false);
      onRefresh();
    }
  }
  // Soft and mixed keep every change and can be undone, so the menu runs them without a dialog.
  async function resetTo(id: string, mode: ResetMode) {
    if (operation.current || mutating || bare || commitOperation.disabled) return;
    operation.current = true;
    setOperationBusy(true);
    try {
      await branchesApi.run({ path: repositoryPath, action: "reset", kind: "commit", name: id, newName: mode });
      showWorktree();
      showToast({
        text: t("reset.done", {
          branch: history?.refs.find((ref) => ref.kind === "local" && ref.current)?.name ?? "HEAD",
          mode: mode[0].toUpperCase() + mode.slice(1),
          commit: id.slice(0, 7),
        }),
        action: { label: "undo.undo", run: () => requestUndo(repositoryPath, "reset") },
      });
    } catch (error) {
      showToast({ text: message(String(error)), error: true });
    } finally {
      operation.current = false;
      setOperationBusy(false);
      onRefresh();
    }
  }
  async function fetchRemotes(remote: string | null) {
    if (operation.current || mutating) return;
    operation.current = true;
    setOperationBusy(true);
    try {
      const result = await gitApi.fetch({ path: repositoryPath, remote, prune: autoPrune });
      if (!remote) setBackgroundFetchError(null);
      showToast({ text: message(result.message) });
    } catch (error) {
      showToast({ text: message(String(error)), error: true });
    } finally {
      operation.current = false;
      setOperationBusy(false);
      onRefresh();
    }
  }
  return {
    heldBranch,
    setHeldBranch,
    checkoutReference,
    blockedCheckout,
    setBlockedCheckout,
    stashAndCheckout,
    resolveHeldBranch,
    resetTo,
    fetchRemotes,
  };
}
