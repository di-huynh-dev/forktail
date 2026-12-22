import { useEffect, useState } from "react";
import { requestUndo } from "@/core/components/undo/UndoControls";
import gitApi from "@/core/services/git.api";
import historyApi from "../services/api";
import { useI18n } from "@/core/i18n/i18n";
import { showToast } from "@/core/components/feedback/Toasts";
import "@/core/components/dialog/RepositoryDialogs.css";
import type { Commit } from "@/core/types/git.types";
import type { CommitOperationKind, CommitOperationState, RebaseAction } from "../types/history.types";
import {
  CommitOperationDialog,
  CommitOperationProgress,
  MergeBlockedDialog,
  MergeDialog,
  shortRef,
  type BlockedMerge,
  type MergeMode,
  type MergeSource,
  type Request,
} from "./CommitOperationDialogs";

const dirtyMergeError = "Salva o metti in stash le modifiche locali prima del merge.";

export default function useCommitOperation({
  repositoryPath,
  refreshRevision,
  bare,
  operation,
  busy,
  changesShown,
  onBusyChange,
  onRefresh,
  onWorktree,
}: {
  repositoryPath: string;
  refreshRevision: number;
  bare: boolean;
  operation: { current: boolean };
  busy: boolean;
  changesShown: boolean;
  onBusyChange: (value: boolean) => void;
  onRefresh: () => void;
  onWorktree: () => void;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<CommitOperationState | null>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<BlockedMerge | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    if (bare) {
      setChecking(false);
      return;
    }
    let active = true;
    setChecking(true);
    historyApi
      .commitOperation({
        path: repositoryPath,
        action: "status",
        kind: "cherry-pick",
        mainline: null,
        ids: [],
        expectedHead: "",
        expectedBranch: "",
        onto: null,
        interactive: false,
      })
      .then((value) => {
        if (active) setState(value);
      })
      .catch((cause) => {
        if (active) {
          setState(null);
          showToast({ error: true, title: t("operation.statusUnavailable"), text: String(cause) });
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, refreshRevision, bare]);
  async function run(
    action: "start" | "fast-forward" | "no-ff" | "continue" | "skip" | "abort",
    mainline: number | null = null,
    commits?: Commit[],
    onto?: string,
    direct?: Request,
    actions?: RebaseAction[] | null,
  ) {
    const req = direct ?? request;
    const starting = action === "start" || action === "fast-forward" || action === "no-ff";
    if (operation.current || busy || (starting && !req)) return;
    const kind = req?.kind ?? state?.kind ?? "cherry-pick";
    operation.current = true;
    onBusyChange(true);
    setError("");
    try {
      const result = await historyApi.commitOperation({
        path: repositoryPath,
        action,
        kind,
        mainline,
        ids: (commits ?? req?.commits)?.map((commit) => commit.id) ?? [],
        expectedHead: req?.head ?? "",
        expectedBranch: req?.branch ?? "",
        onto: onto ?? req?.onto ?? null,
        interactive: req?.interactive ?? false,
        actions: actions ?? null,
      });
      setState(result);
      setRequest(null);
      if (!result.active && result.detail) fail(kind, result.detail);
      else if (!result.active)
        showToast({
          text:
            kind === "merge"
              ? action === "abort"
                ? t("merge.aborted")
                : action === "fast-forward"
                  ? t("merge.fastForwardCompleted")
                  : t("merge.completed")
              : kind === "rebase"
                ? action === "abort"
                  ? t("rebase.aborted")
                  : t("rebase.completed")
                : kind === "revert"
                  ? action === "abort"
                    ? t("revert.aborted")
                    : action === "skip"
                      ? t("revert.skipped")
                      : t("revert.completed")
                  : action === "abort"
                    ? t("cherryPick.aborted")
                    : t("cherryPick.completed"),
          action: action === "abort" ? undefined : { label: "undo.undo", run: () => requestUndo(repositoryPath, kind) },
        });
      onWorktree();
    } catch (cause) {
      // A dirty working directory is the common, fixable case: show the dedicated dialog instead of a bare error line.
      // Keep the source picked in the Merge dialog: it reaches run() as `onto`, not in the request.
      if (starting && kind === "merge" && req && String(cause) === dirtyMergeError) {
        setRequest(null);
        setBlocked({ request: { ...req, onto: onto ?? req.onto }, mode: action as MergeMode });
      } else if (!direct && request) setError(String(cause));
      else fail(kind, String(cause));
    } finally {
      operation.current = false;
      onBusyChange(false);
      onRefresh();
    }
  }
  // Failures outside a dialog become a titled error toast that stays until closed.
  function fail(kind: CommitOperationKind, cause: string) {
    const title =
      kind === "merge"
        ? t("merge.notCompleted")
        : kind === "rebase"
          ? t("rebase.notCompleted")
          : kind === "revert"
            ? t("revert.notCompleted")
            : t("cherryPick.notCompleted");
    showToast({ error: true, title, text: cause.replace(/^[^:\n]+ non completato:\s*/, "") });
  }
  /** Local changes would stop the rebase: stash them first, like Stash and merge. */
  async function stashAndRebase(commits: Commit[], actions: RebaseAction[] | null) {
    const req = request;
    if (!req || operation.current || busy) return;
    operation.current = true;
    onBusyChange(true);
    setError("");
    try {
      await gitApi.createStash({
        path: repositoryPath,
        message: t("rebase.beforeRebasing", { branch: req.branch }),
        paths: null,
      });
    } catch (cause) {
      setError(String(cause));
      operation.current = false;
      onBusyChange(false);
      onRefresh();
      return;
    }
    operation.current = false;
    onBusyChange(false);
    showToast({ text: t("rebase.changesStashed") });
    await run("start", null, commits, undefined, req, actions);
  }
  async function stashAndMerge(req: Request, mode: MergeMode) {
    if (operation.current || busy) return;
    operation.current = true;
    onBusyChange(true);
    setError("");
    try {
      await gitApi.createStash({
        path: repositoryPath,
        message: t("merge.beforeMerging", { source: shortRef(req.onto ?? "") }),
        paths: null,
      });
    } catch (cause) {
      setError(String(cause));
      operation.current = false;
      onBusyChange(false);
      onRefresh();
      return;
    }
    operation.current = false;
    onBusyChange(false);
    setBlocked(null);
    setRequest(null);
    showToast({ text: t("merge.changesStashed") });
    await run(mode, null, [], req.onto, req);
  }
  return {
    active: !!state?.active,
    /** The operation in progress and its open conflicts, for the repository tab. */
    kind: state?.active ? state.kind : null,
    conflicts: state?.active ? state.conflicts : 0,
    disabled: bare || busy || checking || !state || state.active,
    open(kind: CommitOperationKind, commits: Commit[], head: string | null, branch: string | null) {
      if (operation.current || busy || checking || !state || state.active || !head || !branch) return;
      setError("");
      setRequest({ kind, commits, head, branch });
    },
    openMerge(
      sources: MergeSource[],
      source: string | null,
      head: string | null,
      branch: string | null,
      dirty = false,
    ) {
      if (operation.current || busy || checking || !state || state.active || !head || !branch) return;
      setError("");
      setRequest({ kind: "merge", commits: [], head, branch, onto: source ?? undefined, sources, dirty });
    },
    // Explicit choice from a menu or a drop: runs at once, without the dialog.
    merge(source: string, mode: "fast-forward" | "no-ff", head: string | null, branch: string | null) {
      if (operation.current || busy || checking || !state || state.active || !head || !branch) return;
      void run(mode, null, [], source, { kind: "merge", commits: [], head, branch, onto: source });
    },
    /** `drop` opens the interactive rebase with those commits already marked to be dropped. */
    async openRebase(
      onto: string,
      interactive: boolean,
      head: string | null,
      branch: string | null,
      drop: string[] = [],
    ) {
      if (operation.current || busy || checking || !state || state.active || !head || !branch) return;
      setError("");
      onBusyChange(true);
      try {
        const preview = await historyApi.rebasePreview({ path: repositoryPath, onto });
        setRequest({
          kind: "rebase",
          branch: preview.branch,
          head: preview.head,
          onto: preview.onto,
          interactive,
          commits: preview.commits.map(({ id, subject }) => ({ id, subject, parents: [], author: "", timestamp: 0 })),
          actions: Object.fromEntries(drop.map((id) => [id, "drop" as const])),
          published: Object.fromEntries(preview.commits.map((commit) => [commit.id, commit.published])),
          publishedOn: preview.publishedOn,
          dirty: preview.dirty,
          dropping: drop.length > 0,
        });
      } catch (cause) {
        fail("rebase", String(cause));
      } finally {
        onBusyChange(false);
      }
    },
    progress: (
      <>
        {state?.active && (
          <CommitOperationProgress
            state={state}
            busy={busy || checking}
            changesShown={changesShown}
            onAction={(action) => void run(action)}
            onWorktree={onWorktree}
          />
        )}
      </>
    ),
    dialog: blocked ? (
      <MergeBlockedDialog
        blocked={blocked}
        busy={busy}
        error={error}
        onClose={() => {
          if (!operation.current) {
            setBlocked(null);
            setError("");
          }
        }}
        onShowChanges={() => {
          if (!operation.current) {
            setBlocked(null);
            setError("");
            onWorktree();
          }
        }}
        onStashAndMerge={() => {
          if (blocked) void stashAndMerge(blocked.request, blocked.mode);
        }}
      />
    ) : request?.kind === "merge" ? (
      <MergeDialog
        request={request}
        busy={busy}
        error={error}
        onClose={() => {
          if (!operation.current) {
            setRequest(null);
            setError("");
          }
        }}
        onSubmit={(source) => void run("start", null, [], source)}
        onStashAndSubmit={(source) => void stashAndMerge({ ...request, onto: source }, "start")}
        onShowChanges={() => {
          if (!operation.current) {
            setRequest(null);
            setError("");
            onWorktree();
          }
        }}
      />
    ) : (
      request && (
        <CommitOperationDialog
          request={request}
          busy={busy}
          error={error}
          onClose={() => {
            if (!operation.current) {
              setRequest(null);
              setError("");
            }
          }}
          onSubmit={(mainline, commits, actions) => void run("start", mainline, commits, undefined, undefined, actions)}
          onStashAndSubmit={(commits, actions) => void stashAndRebase(commits, actions)}
        />
      )
    ),
  };
}
