import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import branchesApi from "../services/api";
import gitApi from "@/core/services/git.api";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { showToast } from "@/core/components/feedback/Toasts";
import { branchColorIndex, remoteBranchName } from "@/core/git/graph";
import { fuzzyMatch } from "@/core/utils/fuzzy";
import { folderName, staleWorktrees, type Worktree } from "@/core/git/worktrees";
import { sortTagNames } from "@/core/git/tag-order";
import type { GitRef, WorktreeSource } from "@/core/types/git.types";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";

export type Mode = "checkout" | "create" | "detach";

export const lane = (name: string) => `var(--lane-${branchColorIndex(name)})`;

export type DialogProps = {
  repositoryPath: string;
  busy: boolean;
  operation: { current: boolean };
  onBusyChange: (busy: boolean) => void;
  onRefresh: () => void;
  onClose: () => void;
};

export async function perform(props: DialogProps, setError: (error: string) => void, action: () => Promise<void>) {
  if (props.operation.current || props.busy) return false;
  props.operation.current = true;
  props.onBusyChange(true);
  setError("");
  try {
    await action();
    return true;
  } catch (cause) {
    setError(String(cause));
    return false;
  } finally {
    props.operation.current = false;
    props.onBusyChange(false);
    props.onRefresh();
  }
}

export function CreateWorktreeDialog({
  source,
  refs,
  worktrees,
  onCreated,
  ...props
}: DialogProps & {
  source: WorktreeSource | null;
  refs: GitRef[];
  worktrees: Worktree[];
  onCreated: (path: string, newTab: boolean | null) => void;
}) {
  const { t, message } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const inUse = useMemo(
    () => new Set(worktrees.map((worktree) => worktree.branch).filter((branch): branch is string => !!branch)),
    [worktrees],
  );
  const options = useMemo(() => {
    const list: WorktreeSource[] = [
      ...refs
        .filter((reference) => reference.kind === "local")
        .map((reference) => ({ kind: "local" as const, name: reference.name })),
      ...refs
        .filter((reference) => reference.kind === "remote" && !reference.name.endsWith("/HEAD"))
        .map((reference) => ({ kind: "remote" as const, name: reference.name })),
      ...sortTagNames(
        refs.filter((reference) => reference.kind === "tag"),
        (reference) => reference.name,
      ).map((reference) => ({ kind: "tag" as const, name: reference.name })),
    ];
    if (source?.kind === "commit") list.unshift(source);
    return list;
  }, [refs, source]);
  const initial =
    source ?? options.find((option) => option.kind === "local" && !inUse.has(option.name)) ?? options[0] ?? null;
  const [selected, setSelected] = useState<WorktreeSource | null>(initial);
  const [filter, setFilter] = useState("");
  const defaultMode = (choice: WorktreeSource | null): Mode =>
    choice?.kind === "local" && !inUse.has(choice.name) ? "checkout" : choice?.kind === "tag" ? "detach" : "create";
  const [mode, setMode] = useState<Mode>(defaultMode(initial));
  const [branch, setBranch] = useState(initial?.kind === "remote" ? remoteBranchName(initial.name) : "");
  const [target, setTarget] = useState("");
  const [targetEdited, setTargetEdited] = useState(false);
  const [open, setOpen] = useState(true);
  const [newTab, setNewTab] = useState(true);
  const [error, setError] = useState("");
  const short = (choice: WorktreeSource) => (choice.kind === "commit" ? choice.name.slice(0, 7) : choice.name);
  const folderSource = !selected
    ? ""
    : mode === "checkout"
      ? selected.name
      : mode === "create"
        ? branch.trim() || (selected.kind === "remote" ? remoteBranchName(selected.name) : short(selected))
        : short(selected);
  useEffect(() => {
    if (targetEdited || !folderSource) return;
    let active = true;
    const timer = setTimeout(
      () =>
        void branchesApi
          .worktreeSuggestion({ path: props.repositoryPath, name: folderSource })
          .then((value) => {
            if (active) setTarget(value);
          })
          .catch(() => {}),
      150,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [folderSource, targetEdited, props.repositoryPath]);
  const pick = (choice: WorktreeSource) => {
    setSelected(choice);
    setMode(defaultMode(choice));
    setBranch(choice.kind === "remote" ? remoteBranchName(choice.name) : "");
  };
  const visible = options
    .map((choice) => ({ choice, match: fuzzyMatch(choice.name, filter) }))
    .filter(({ match }) => !!match) as { choice: WorktreeSource; match: { marks: number[] } }[];
  const groups: [WorktreeSource["kind"], string][] = [
    ["commit", t("worktrees.create.commit")],
    ["local", t("worktrees.create.localBranches")],
    ["remote", t("worktrees.create.remoteBranches")],
    ["tag", t("worktrees.create.tags")],
  ];
  const checkoutBlocked = selected?.kind !== "local" || inUse.has(selected.name);
  const valid =
    !!selected &&
    !!target.trim() &&
    (mode !== "create" || !!branch.trim()) &&
    !(mode === "checkout" && checkoutBlocked);
  return (
    <dialog
      ref={dialog}
      className="git-dialog worktree-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!props.operation.current) props.onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        aria-busy={props.busy}
        onSubmit={async (event) => {
          event.preventDefault();
          if (!valid || !selected) return;
          let created = "";
          const done = await perform(props, setError, async () => {
            created = await branchesApi.addWorktree({
              path: props.repositoryPath,
              target: target.trim(),
              mode,
              kind: selected.kind,
              reference: selected.name,
              newBranch: mode === "create" ? branch.trim() : "",
            });
          });
          if (!done) return;
          showToast({ text: t("worktrees.created", { name: folderName(created) }) });
          props.onClose();
          onCreated(created, open ? newTab : null);
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="folder-git-2" size={14} />
          </span>
          <div>
            <h2 id={id}>{t("worktrees.create.title")}</h2>
            <p>
              {source ? (
                <>
                  {t(source.kind === "commit" ? "worktrees.create.fromCommit" : "worktrees.create.from")}{" "}
                  <code
                    style={
                      {
                        "--lane":
                          source.kind === "commit"
                            ? undefined
                            : lane(source.kind === "remote" ? remoteBranchName(source.name) : source.name),
                      } as CSSProperties
                    }
                  >
                    {short(source)}
                  </code>
                </>
              ) : (
                t("worktrees.create.description")
              )}
            </p>
          </div>
        </header>
        <fieldset disabled={props.busy}>
          {!source && (
            <div className="ref-picker">
              <span className="ref-picker-label">{t("worktrees.create.reference")}</span>
              <label className="ref-filter">
                <Icon name="search" size={14} />
                <span className="sr-only">{t("worktrees.create.reference")}</span>
                <input
                  value={filter}
                  autoFocus
                  placeholder={t("worktrees.create.filterPlaceholder")}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => setFilter(event.target.value)}
                />
              </label>
              <div className="ref-list worktree-ref-list" role="listbox" aria-label={t("worktrees.create.reference")}>
                {groups.map(([group, title]) => {
                  const items = visible.filter(({ choice }) => choice.kind === group);
                  return (
                    items.length > 0 && (
                      <div role="group" aria-label={title} key={group}>
                        <div className="ref-group" aria-hidden="true">
                          {title}
                        </div>
                        {items.map(({ choice, match }) => (
                          <div
                            key={`${choice.kind}:${choice.name}`}
                            role="option"
                            aria-selected={selected?.kind === choice.kind && selected.name === choice.name}
                            className="ref-option"
                            onClick={() => pick(choice)}
                          >
                            <span
                              className="ref-dot"
                              style={
                                {
                                  "--lane":
                                    choice.kind === "commit" || choice.kind === "tag"
                                      ? "var(--muted)"
                                      : lane(choice.kind === "remote" ? remoteBranchName(choice.name) : choice.name),
                                } as CSSProperties
                              }
                            />
                            <span className="ref-name">
                              {[...short(choice)].map((char, index) =>
                                match.marks.includes(index) ? <mark key={index}>{char}</mark> : char,
                              )}
                            </span>
                            {choice.kind === "local" && inUse.has(choice.name) && (
                              <small>{t("worktrees.create.inUse")}</small>
                            )}
                          </div>
                        ))}
                      </div>
                    )
                  );
                })}
                {!visible.length && <p className="ref-empty">{t("common.noResultsFor", { query: filter })}</p>}
              </div>
            </div>
          )}
          <div className="ref-picker">
            <span className="ref-picker-label">{t("worktrees.create.branch")}</span>
            <div className="dialog-segments" role="group" aria-label={t("worktrees.create.branch")}>
              <button
                type="button"
                aria-pressed={mode === "checkout"}
                disabled={checkoutBlocked}
                title={
                  checkoutBlocked && selected?.kind === "local"
                    ? t("worktrees.create.inUseHint", { name: selected.name })
                    : undefined
                }
                onClick={() => setMode("checkout")}
              >
                {selected?.kind === "local"
                  ? t("worktrees.create.useBranch", { name: selected.name })
                  : t("worktrees.create.useExisting")}
              </button>
              <button type="button" aria-pressed={mode === "create"} onClick={() => setMode("create")}>
                {t("worktrees.create.newBranch")}
              </button>
              <button type="button" aria-pressed={mode === "detach"} onClick={() => setMode("detach")}>
                {t("worktrees.create.detached")}
              </button>
            </div>
          </div>
          {mode === "create" && (
            <label>
              {t("worktrees.create.branchName")}
              <input
                className="worktree-mono"
                value={branch}
                autoFocus={!!source}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setBranch(event.target.value)}
              />
            </label>
          )}
          {mode === "detach" && (
            <p className="dialog-note">
              <Icon name="info" size={14} />
              <span>{t("worktrees.create.detachedHint")}</span>
            </p>
          )}
          <label>
            {t("worktrees.create.folder")}
            <span className="worktree-folder-row">
              <input
                className="worktree-mono"
                value={target}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => {
                  setTarget(event.target.value);
                  setTargetEdited(true);
                }}
              />
              <button
                type="button"
                onClick={() =>
                  void gitApi
                    .selectDirectory({ defaultPath: target || null })
                    .then((value) => {
                      if (value) {
                        setTarget(value);
                        setTargetEdited(true);
                      }
                    })
                    .catch((cause) => setError(String(cause)))
                }
              >
                {t("worktrees.create.browse")}
              </button>
            </span>
          </label>
          <div className="worktree-open-row">
            <label className="worktree-check">
              <input type="checkbox" checked={open} onChange={(event) => setOpen(event.target.checked)} />
              {t("worktrees.create.openAfter")}
            </label>
            <select
              aria-label={t("worktrees.create.openWhere")}
              value={newTab ? "tab" : "here"}
              disabled={!open}
              onChange={(event) => setNewTab(event.target.value === "tab")}
            >
              <option value="tab">{t("worktrees.create.inNewTab")}</option>
              <option value="here">{t("worktrees.create.inThisTab")}</option>
            </select>
          </div>
          {error && (
            <p className="error" role="alert">
              {message(error)}
            </p>
          )}
          <footer>
            <button type="button" onClick={props.onClose}>
              {t("common.cancel")}
            </button>
            <span className="dialog-spacer" />
            <button className="primary" disabled={!valid}>
              <Icon name="plus" size={13} />
              {props.busy ? t("common.pleaseWait") : t("worktrees.create.submit")}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}

export function RemoveWorktreeDialog({ worktree, ...props }: DialogProps & { worktree: Worktree }) {
  const { t, message } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [branch, setBranch] = useState<"none" | "local" | "remote">("none");
  const [error, setError] = useState("");
  const changes = worktree.changes ?? 0;
  const name = folderName(worktree.path);
  return (
    <dialog
      ref={dialog}
      className="git-dialog worktree-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!props.operation.current) props.onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        aria-busy={props.busy}
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await perform(props, setError, () =>
            branchesApi.removeWorktree({
              path: props.repositoryPath,
              worktree: worktree.path,
              force: changes > 0,
              branch,
            }),
          );
          if (done) {
            showToast({ text: t("worktrees.removed", { name }) });
            props.onClose();
          }
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph worktree-danger-glyph">
            <Icon name="trash-2" size={14} />
          </span>
          <div>
            <h2 id={id}>{t("worktrees.remove.title", { name })}</h2>
            <p>
              <code>{worktree.path}</code>
            </p>
          </div>
        </header>
        <fieldset disabled={props.busy}>
          {changes > 0 && (
            <p className="dialog-note is-warning">
              <Icon name="triangle-alert" size={14} />
              <span>{t("worktrees.remove.dirty", { count: changes })}</span>
            </p>
          )}
          <div className="reset-modes" role="radiogroup" aria-label={t("worktrees.remove.what")}>
            <label className="reset-mode">
              <input type="radio" name="branch" checked={branch === "none"} onChange={() => setBranch("none")} />
              <span>
                <strong>{t("worktrees.remove.onlyWorktree")}</strong>
                <small>
                  {worktree.branch
                    ? t("worktrees.remove.onlyWorktreeHint", { branch: worktree.branch })
                    : t("worktrees.remove.onlyWorktreeDetached")}
                </small>
              </span>
            </label>
            {worktree.branch && (
              <label className="reset-mode is-danger">
                <input type="radio" name="branch" checked={branch === "local"} onChange={() => setBranch("local")} />
                <span>
                  <strong>{t("worktrees.remove.withLocal")}</strong>
                  <small>{t("worktrees.remove.withLocalHint", { branch: worktree.branch })}</small>
                </span>
              </label>
            )}
            {worktree.branch && (
              <label className="reset-mode is-danger">
                <input type="radio" name="branch" checked={branch === "remote"} onChange={() => setBranch("remote")} />
                <span>
                  <strong>{t("worktrees.remove.withRemote")}</strong>
                  <small>{t("worktrees.remove.withRemoteHint", { branch: worktree.branch })}</small>
                </span>
              </label>
            )}
          </div>
          {error && (
            <p className="error" role="alert">
              {message(error)}
            </p>
          )}
          <footer>
            <span className="dialog-spacer" />
            <button type="button" data-autofocus onClick={props.onClose}>
              {t("common.cancel")}
            </button>
            <button className="dialog-danger">
              <Icon name="trash-2" size={13} />
              {props.busy
                ? t("common.pleaseWait")
                : changes > 0
                  ? t("worktrees.remove.submitDirty", { count: changes })
                  : t("worktrees.remove.submit")}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}

export function LockWorktreeDialog({ worktree, ...props }: DialogProps & { worktree: Worktree }) {
  const { t, message } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const name = folderName(worktree.path);
  return (
    <dialog
      ref={dialog}
      className="git-dialog worktree-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!props.operation.current) props.onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        aria-busy={props.busy}
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await perform(props, setError, () =>
            branchesApi.lockWorktree({ path: props.repositoryPath, worktree: worktree.path, lock: true, reason }),
          );
          if (done) {
            showToast({ text: t("worktrees.locked", { name }) });
            props.onClose();
          }
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="lock" size={14} />
          </span>
          <div>
            <h2 id={id}>{t("worktrees.lock.title", { name })}</h2>
            <p>
              <code>{worktree.path}</code>
            </p>
          </div>
        </header>
        <fieldset disabled={props.busy}>
          <p className="worktree-muted">{t("worktrees.lock.description")}</p>
          <label>
            {t("worktrees.lock.reason")}
            <input
              value={reason}
              autoFocus
              placeholder={t("worktrees.lock.reasonPlaceholder")}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {message(error)}
            </p>
          )}
          <footer>
            <button type="button" onClick={props.onClose}>
              {t("common.cancel")}
            </button>
            <span className="dialog-spacer" />
            <button className="primary">
              <Icon name="lock" size={13} />
              {props.busy ? t("common.pleaseWait") : t("worktrees.lock.submit")}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}

export function PruneWorktreesDialog({ worktrees, ...props }: DialogProps & { worktrees: Worktree[] }) {
  const { t, message } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [error, setError] = useState("");
  const missing = worktrees.filter((worktree) => worktree.prunable);
  const stale = staleWorktrees(worktrees);
  return (
    <dialog
      ref={dialog}
      className="git-dialog worktree-dialog"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        if (!props.operation.current) props.onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        aria-busy={props.busy}
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await perform(props, setError, () => branchesApi.pruneWorktrees({ path: props.repositoryPath }));
          if (done) {
            showToast({ text: t("worktrees.pruned", { count: stale.length }) });
            props.onClose();
          }
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="eraser" size={14} />
          </span>
          <div>
            <h2 id={id}>{t("worktrees.prune.title")}</h2>
            <p>git worktree prune</p>
          </div>
        </header>
        <fieldset disabled={props.busy}>
          <p>{t("worktrees.prune.description")}</p>
          <ul className="worktree-stale-list">
            {missing.map((worktree) => (
              <li key={worktree.path} className={worktree.locked !== null ? "is-locked" : undefined}>
                <Icon name={worktree.locked !== null ? "lock" : "triangle-alert"} size={13} />
                <code title={worktree.path}>{worktree.path}</code>
                <small>
                  {worktree.locked !== null
                    ? t("worktrees.prune.lockedExcluded")
                    : (worktree.branch ?? worktree.head.slice(0, 7))}
                </small>
              </li>
            ))}
          </ul>
          {error && (
            <p className="error" role="alert">
              {message(error)}
            </p>
          )}
          <footer>
            <span className="dialog-spacer" />
            <button type="button" onClick={props.onClose}>
              {t("common.cancel")}
            </button>
            <button className="primary" autoFocus disabled={!stale.length}>
              <Icon name="eraser" size={13} />
              {props.busy ? t("common.pleaseWait") : t("worktrees.prune.submit", { count: stale.length })}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}
