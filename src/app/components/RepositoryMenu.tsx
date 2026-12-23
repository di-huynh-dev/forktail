import { Icon } from "@/core/components/icon/WorkspaceControls";
import { openInExternalEditor, openInExternalTerminal } from "@/core/services/external-tools";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { BranchRequest } from "@/pages/branches/components/BranchDialog";

export function RepositoryMenu({
  repositoryMenu,
  mutating,
  bare,
  setBranchRequest,
  selectedCommit,
  onOpen,
  onFetch,
  mergeDisabled,
  openMerge,
  toggleTerminal,
  terminalOpen,
  toolView,
  showToolView,
  openExternally,
  repositoryPath,
  repositoryName,
  gitDir,
}: {
  repositoryMenu: RefObject<HTMLDetailsElement | null>;
  mutating: boolean;
  bare: boolean;
  setBranchRequest: Dispatch<SetStateAction<BranchRequest | null>>;
  selectedCommit: string | null;
  onOpen: () => void;
  onFetch: () => void;
  mergeDisabled: boolean;
  openMerge: (source: string | null) => void;
  toggleTerminal: () => void;
  terminalOpen: boolean;
  toolView: "terminal" | "activity";
  showToolView: (view: "terminal" | "activity") => void;
  openExternally: (open: () => Promise<unknown>) => undefined;
  repositoryPath: string;
  repositoryName: string;
  gitDir: string;
}) {
  const { t } = useI18n();
  return (
    <details
      ref={repositoryMenu}
      className="repo-metadata"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          repositoryMenu.current!.open = false;
          repositoryMenu.current?.querySelector<HTMLElement>("summary")?.focus();
        }
      }}
    >
      <summary aria-label={t("repository.moreActions")} title={t("repository.moreActions")}>
        <Icon name="ellipsis" />
      </summary>
      <div>
        <button
          className="action-trigger"
          disabled={mutating || bare}
          onClick={() => {
            repositoryMenu.current!.open = false;
            repositoryMenu.current?.querySelector<HTMLElement>("summary")?.focus();
            setBranchRequest({
              action: "create",
              kind: selectedCommit ? "commit" : "head",
              name: selectedCommit ?? "HEAD",
            });
          }}
        >
          <Icon name="git-branch" />
          <span className="control-label">{t("branch.create")}</span>
        </button>
        <button
          className="action-trigger"
          disabled={mutating}
          onClick={() => {
            repositoryMenu.current!.open = false;
            onOpen();
          }}
        >
          <Icon name="folder-git-2" />
          <span>{t("repository.openTitle")}</span>
        </button>
        <button
          className="action-trigger"
          disabled={mutating}
          onClick={() => {
            repositoryMenu.current!.open = false;
            repositoryMenu.current?.querySelector<HTMLElement>("summary")?.focus();
            onFetch();
          }}
        >
          <Icon name="refresh-cw" />
          <span>{t("pull.mode.fetchAll")}</span>
        </button>
        <button
          className="action-trigger"
          disabled={mergeDisabled}
          onClick={() => {
            repositoryMenu.current!.open = false;
            openMerge(null);
          }}
        >
          <Icon name="git-merge" />
          <span>Merge</span>
        </button>
        <button
          className="action-trigger"
          onClick={() => {
            repositoryMenu.current!.open = false;
            toggleTerminal();
          }}
        >
          <Icon name="terminal" />
          <span>{t(terminalOpen && toolView === "terminal" ? "terminal.hide" : "terminal.show")}</span>
        </button>
        <button
          className="action-trigger"
          onClick={() => {
            repositoryMenu.current!.open = false;
            showToolView("activity");
          }}
        >
          <Icon name="list-filter" />
          <span>{t("activity.show")}</span>
        </button>
        <button
          className="action-trigger"
          onClick={() => {
            repositoryMenu.current!.open = false;
            openExternally(() => openInExternalTerminal(repositoryPath));
          }}
        >
          <Icon name="terminal" />
          <span>{t("repository.openInTerminal")}</span>
        </button>
        <button
          className="action-trigger"
          onClick={() => {
            repositoryMenu.current!.open = false;
            openExternally(() => openInExternalEditor(repositoryPath));
          }}
        >
          <Icon name="square-arrow-out-up-right" />
          <span>{t("repository.openInEditor")}</span>
        </button>
        <section className="repository-menu-info" aria-label={t("repository.information")}>
          <strong>{repositoryName}</strong>
          <p>{bare ? t("repository.bare") : t("diff.workingDirectory")}</p>
          <p>{repositoryPath}</p>
          <p>
            {t("repository.gitDirectory")} <code>{gitDir}</code>
          </p>
        </section>
      </div>
    </details>
  );
}
