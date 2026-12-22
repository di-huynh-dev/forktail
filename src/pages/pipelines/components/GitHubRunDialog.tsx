import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import gitApi from "@/core/services/git.api";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { fuzzyMatch } from "@/core/utils/fuzzy";
import { branchColorIndex } from "@/core/git/graph";
import { nextItemIndex } from "@/core/utils/keyboard";
import type { GitHubError, GitHubWorkflow } from "../utils/github";
import { pipelineRefKey, type PipelineRef } from "./PipelineShared";

export function RunWorkflowDialog({
  repositoryPath,
  remote,
  refs,
  branch,
  workflows,
  initialWorkflowId,
  busy,
  error,
  onClose,
  onRun,
}: {
  repositoryPath: string;
  remote: string;
  refs: PipelineRef[];
  branch: string | null;
  workflows: GitHubWorkflow[];
  initialWorkflowId: number | null;
  busy: boolean;
  error: GitHubError | null;
  onClose: () => void;
  onRun: (workflowId: number, reference: string, inputs: Record<string, string>) => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const dispatchable = workflows.filter((w) => w.canDispatch);
  const available = dispatchable.length > 0 ? dispatchable : workflows;
  const [workflowId, setWorkflowId] = useState<number>(() => {
    if (initialWorkflowId && available.some((w) => w.id === initialWorkflowId)) return initialWorkflowId;
    return available[0]?.id ?? 0;
  });
  const activeWorkflow = available.find((w) => w.id === workflowId) ?? available[0] ?? null;

  const [selected, setSelected] = useState(() =>
    refs.some((ref) => !ref.tag && ref.name === branch) ? `branch:${branch}` : "",
  );
  const [filter, setFilter] = useState("");
  const picked = useRef(false);
  const reference = selected.slice(selected.indexOf(":") + 1);
  const [inputValues, setInputValues] = useState<Record<string, string>>({});

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    let current = true;
    gitApi
      .pullInfo({ path: repositoryPath })
      .then((info) => {
        const upstream = info.upstreamRemote === remote ? info.upstreamBranch : null;
        if (current && !picked.current && upstream && refs.some((ref) => !ref.tag && ref.name === upstream)) {
          setSelected(`branch:${upstream}`);
        }
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Seed default input values when switching workflow.
  useEffect(() => {
    if (!activeWorkflow) return;
    const defaults: Record<string, string> = {};
    for (const input of activeWorkflow.inputs) {
      if (input.default !== null) defaults[input.name] = input.default;
      else if (input.inputType === "boolean") defaults[input.name] = "false";
      else if (input.inputType === "choice" && input.options[0]) defaults[input.name] = input.options[0];
      else defaults[input.name] = "";
    }
    setInputValues(defaults);
  }, [activeWorkflow?.id]);

  const options = refs.flatMap((ref) => {
    const match = fuzzyMatch(ref.name, filter);
    return match ? [{ ...ref, match }] : [];
  });
  const selectedIndex = options.findIndex((ref) => pipelineRefKey(ref) === selected);
  useEffect(() => {
    if (selectedIndex >= 0) document.getElementById(`${listId}-${selectedIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, listId]);
  const pick = (key: string) => {
    picked.current = true;
    setSelected(key);
  };

  const missingRequired = (activeWorkflow?.inputs ?? []).some(
    (input) => input.required && !(inputValues[input.name] ?? "").trim(),
  );

  return (
    <dialog
      ref={dialog}
      className="git-dialog new-pipeline"
      aria-labelledby="run-workflow-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!activeWorkflow || !reference || missingRequired || busy) return;
          const payload: Record<string, string> = {};
          for (const input of activeWorkflow.inputs) {
            const value = inputValues[input.name] ?? "";
            if (value !== "" || input.required || input.inputType === "boolean") {
              payload[input.name] = value;
            }
          }
          onRun(activeWorkflow.id, reference, payload);
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="workflow" />
          </span>
          <h2 id="run-workflow-title">{t("github.runWorkflow")}</h2>
        </header>
        <p>{t("github.runsRemoteCodeHint")}</p>
        {!dispatchable.length && workflows.length > 0 && (
          <p className="dialog-note is-warning">
            <Icon name="info" size={14} />
            <span>{t("github.noDispatchableDetected")}</span>
          </p>
        )}
        {error && (
          <div className="gitlab-error" role="alert">
            {t(`github.error.${error.code}`)}
            {error.reason && <pre>{error.reason}</pre>}
          </div>
        )}
        <fieldset disabled={busy || !available.length}>
          <label className="dialog-field">
            {t("github.workflow")}
            <select value={activeWorkflow?.id ?? ""} onChange={(event) => setWorkflowId(Number(event.target.value))}>
              {available.map((wf) => (
                <option key={wf.id} value={wf.id}>
                  {wf.name} ({wf.path})
                </option>
              ))}
            </select>
          </label>
          <div className="ref-picker">
            <span className="ref-picker-label">{t("pipelines.remoteBranchOrTag")}</span>
            <label className="ref-filter">
              <Icon name="search" size={14} />
              <input
                autoFocus
                role="combobox"
                aria-label={t("pipelines.remoteBranchOrTag")}
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={selectedIndex >= 0 ? `${listId}-${selectedIndex}` : undefined}
                placeholder={t("branch.searchPlaceholder")}
                value={filter}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setFilter(event.target.value);
                  const first = refs.find((ref) => fuzzyMatch(ref.name, event.target.value));
                  pick(first ? pipelineRefKey(first) : "");
                }}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                  event.preventDefault();
                  const next = nextItemIndex(selectedIndex, options.length, event.key === "ArrowUp");
                  if (options[next]) pick(pipelineRefKey(options[next]));
                }}
              />
            </label>
            <div className="ref-list" id={listId} role="listbox" aria-label={t("pipelines.remoteBranchOrTag")}>
              {[false, true].map(
                (tag) =>
                  options.some((ref) => ref.tag === tag) && (
                    <div
                      role="group"
                      aria-label={t(tag ? "pipelines.refGroup.tags" : "pipelines.refGroup.branches")}
                      key={String(tag)}
                    >
                      <div className="ref-group" aria-hidden="true">
                        {t(tag ? "pipelines.refGroup.tags" : "pipelines.refGroup.branches")}
                      </div>
                      {options.map(
                        (ref, index) =>
                          ref.tag === tag && (
                            <div
                              id={`${listId}-${index}`}
                              key={pipelineRefKey(ref)}
                              className="ref-option"
                              role="option"
                              aria-selected={pipelineRefKey(ref) === selected}
                              onClick={() => {
                                if (!busy) pick(pipelineRefKey(ref));
                              }}
                              onDoubleClick={(event) => {
                                if (!busy) {
                                  pick(pipelineRefKey(ref));
                                  event.currentTarget.closest("form")?.requestSubmit();
                                }
                              }}
                            >
                              {tag ? (
                                <Icon name="tag" size={12} />
                              ) : (
                                <span
                                  className="ref-dot"
                                  style={{ "--lane": `var(--lane-${branchColorIndex(ref.name)})` } as CSSProperties}
                                />
                              )}
                              <span className="ref-name">
                                {[...ref.name].map((char, position) =>
                                  ref.match.marks.includes(position) ? <mark key={position}>{char}</mark> : char,
                                )}
                              </span>
                            </div>
                          ),
                      )}
                    </div>
                  ),
              )}
              {!options.length && (
                <p className="ref-empty">
                  {refs.length ? t("common.noResultsFor", { query: filter }) : t("pipelines.noRemoteRefs", { remote })}
                </p>
              )}
            </div>
          </div>

          {activeWorkflow && activeWorkflow.inputs.length > 0 && (
            <div className="workflow-inputs">
              <span className="ref-picker-label">{t("github.inputs")}</span>
              {activeWorkflow.inputs.map((input) => {
                const value = inputValues[input.name] ?? "";
                const setVal = (next: string) => setInputValues((prev) => ({ ...prev, [input.name]: next }));
                if (input.inputType === "boolean") {
                  return (
                    <label className="workflow-input-bool" key={input.name}>
                      <input
                        type="checkbox"
                        checked={value === "true"}
                        onChange={(event) => setVal(event.target.checked ? "true" : "false")}
                      />
                      <span>
                        <strong>{input.name}</strong>
                        {input.description && <small> — {input.description}</small>}
                      </span>
                    </label>
                  );
                }
                if (input.inputType === "choice" && input.options.length > 0) {
                  return (
                    <label className="dialog-field" key={input.name}>
                      <span>
                        {input.name}
                        {input.required ? " *" : ""}
                        {input.description ? ` · ${input.description}` : ""}
                      </span>
                      <select value={value} onChange={(event) => setVal(event.target.value)}>
                        {input.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                return (
                  <label className="dialog-field" key={input.name}>
                    <span>
                      {input.name}
                      {input.required ? " *" : ""}
                      {input.description ? ` · ${input.description}` : ""}
                    </span>
                    <input
                      type={input.inputType === "number" ? "number" : "text"}
                      required={input.required}
                      value={value}
                      placeholder={input.default ?? ""}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => setVal(event.target.value)}
                    />
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>
        <footer>
          <button type="button" disabled={busy} onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button className="primary" type="submit" disabled={busy || !activeWorkflow || !reference || missingRequired}>
            {t(busy ? "pipelines.starting" : "github.runWorkflow")}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
