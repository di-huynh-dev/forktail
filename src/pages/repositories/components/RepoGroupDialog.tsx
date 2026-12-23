import { useEffect, useId, useRef, useState } from "react";
import gitApi from "@/core/services/git.api";
import repositoriesApi from "../services/api";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { baseName, nameOf } from "../utils/repo-names";
import type { RepoGroup } from "../utils/repo-groups";
import type { RepositoryTab } from "../utils/repository-session";
import type { Candidate } from "../types/repositories.types";

export function GroupDialog({
  group,
  adding,
  tabs,
  onSave,
  onClose,
}: {
  group: RepoGroup | null;
  adding?: { groups: RepoGroup[]; targetId: string | null };
  tabs: RepositoryTab[];
  onSave: (value: { id?: string; name: string; paths: string[] }) => void;
  onClose: () => void;
}) {
  const { t, message } = useI18n();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const tabCandidates: Candidate[] = [...(group?.paths ?? []), ...tabs.map((tab) => tab.repository.path)]
    .filter((path, index, all) => all.indexOf(path) === index)
    .map((path) => ({ path, name: nameOf(path, tabs) }));
  const [mode, setMode] = useState<"tabs" | "folder">(adding ? "folder" : "tabs");
  const [name, setName] = useState(group?.name ?? "");
  const [targetId, setTargetId] = useState(adding?.targetId ?? "");
  const target = adding?.groups.find(({ id }) => id === targetId) ?? null;
  const [folder, setFolder] = useState<{ path: string; repositories: Candidate[] } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(group?.paths ?? tabs.map((tab) => tab.repository.path)),
  );
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    element.querySelector<HTMLElement>(adding ? ".group-folder" : "input")?.focus();
    return () => {
      element.close();
      previous?.focus();
    };
  }, []);
  const candidates = mode === "tabs" ? tabCandidates : (folder?.repositories ?? []);
  const selected = candidates.filter((candidate) => checked.has(candidate.path)).map((candidate) => candidate.path);
  const complete = (!!target || !!name.trim()) && selected.length > 0;
  const title = adding ? t("groups.addProjects") : group ? t("groups.edit") : t("groups.new");
  async function chooseFolder() {
    setError("");
    setSearching(true);
    try {
      const path = await gitApi.selectDirectory({ defaultPath: folder?.path ?? null });
      if (!path) return;
      const repositories = await repositoriesApi.findRepositories({ folder: path });
      setFolder({ path, repositories });
      setChecked(new Set(repositories.map((repository) => repository.path)));
      if (!name.trim()) setName(baseName(path));
      if (!repositories.length) setError(t("groups.noRepositoryInFolder"));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSearching(false);
    }
  }
  const switchMode = (next: "tabs" | "folder") => {
    setMode(next);
    setError("");
    if (next === "tabs") setChecked(new Set(group?.paths ?? tabs.map((tab) => tab.repository.path)));
    else if (folder) setChecked(new Set(folder.repositories.map((repository) => repository.path)));
  };
  return (
    <dialog
      ref={dialog}
      className="git-dialog group-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!complete) return;
          if (target) onSave({ id: target.id, name: target.name, paths: [...target.paths, ...selected] });
          else onSave({ id: group?.id, name, paths: selected });
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="layers" size={14} />
          </span>
          <div>
            <h2 id={titleId}>{title}</h2>
            <p>
              {mode === "folder" && folder ? (
                <>
                  {t("branch.from")} <code>{folder.path}</code> ·{" "}
                  {t("groups.repositoriesFound", { count: folder.repositories.length })}
                </>
              ) : (
                t("groups.openTogetherHint")
              )}
            </p>
          </div>
        </header>
        <fieldset disabled={searching}>
          <div className="dialog-segments" role="group" aria-label={t("groups.source")}>
            <button type="button" aria-pressed={mode === "tabs"} onClick={() => switchMode("tabs")}>
              {t("groups.fromOpenTabs")}
            </button>
            <button type="button" aria-pressed={mode === "folder"} onClick={() => switchMode("folder")}>
              {t("groups.fromFolder")}
            </button>
          </div>
          {!!adding?.groups.length && (
            <label className="dialog-field">
              {t("groups.addTo")}
              <select value={target?.id ?? ""} onChange={(event) => setTargetId(event.target.value)}>
                <option value="">{t("groups.new")}</option>
                {adding.groups.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!target && (
            <label className="dialog-field">
              {t("common.name")}
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder={t("groups.namePlaceholder")}
              />
            </label>
          )}
          {mode === "folder" && (
            <button type="button" className="group-folder" onClick={() => void chooseFolder()}>
              <Icon name="folder-open" size={14} />
              <span>{folder ? folder.path : t("groups.chooseFolder")}</span>
              {searching && <small>{t("graph.search.searching")}</small>}
            </button>
          )}
          {candidates.length > 0 && (
            <div className="ref-picker">
              <span className="ref-picker-label">{t("common.repository")}</span>
              <ul className="group-candidates">
                {candidates.map((candidate) => (
                  <li key={candidate.path}>
                    <label title={candidate.path}>
                      <input
                        type="checkbox"
                        checked={checked.has(candidate.path)}
                        onChange={(event) =>
                          setChecked((current) => {
                            const next = new Set(current);
                            if (event.target.checked) next.add(candidate.path);
                            else next.delete(candidate.path);
                            return next;
                          })
                        }
                      />
                      <Icon name="folder-git-2" size={14} />
                      <span className="ref-name">{candidate.name}</span>
                      <small>{candidate.path}</small>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {mode === "tabs" && !candidates.length && (
            <p className="dialog-note">
              <Icon name="info" size={14} />
              {t("groups.noTabsOpenHint")}
            </p>
          )}
          <p className="dialog-note">
            <Icon name="info" size={14} />
            {t("groups.rememberOnlyHint")}
          </p>
          {error && (
            <p className="dialog-note is-warning" role="alert">
              <Icon name="info" size={14} />
              {message(error)}
            </p>
          )}
        </fieldset>
        <footer>
          <span className="dialog-hint">
            <kbd>↵</kbd> {adding ? t("groups.addLower") : group ? t("conflicts.saveLower") : t("groups.createLower")}
          </span>
          <button type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="primary" disabled={!complete}>
            {adding ? t("groups.addProjects") : group ? t("groups.save") : t("groups.create")}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
