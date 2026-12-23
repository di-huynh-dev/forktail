import { useId, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import branchesApi from "../services/api";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { SearchSelect } from "@/core/components/select/SearchSelect";
import "@/core/components/dialog/RepositoryDialogs.css";
import type { GitRef } from "@/core/types/git.types";

/** Chooses which remote-tracking branch a local branch pulls from and compares with, or none. */
export default function UpstreamDialog({
  branch,
  references,
  repositoryPath,
  busy,
  operation,
  onBusyChange,
  onClose,
  onRefresh,
}: {
  branch: GitRef;
  references: GitRef[];
  repositoryPath: string;
  busy: boolean;
  operation: { current: boolean };
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const { t, message } = useI18n();
  const titleId = useId();
  const dialog = useModalDialog(".search-select-trigger");
  const [upstream, setUpstream] = useState(branch.upstream ?? "");
  const [error, setError] = useState("");
  const remotes = references.filter((reference) => reference.kind === "remote" && !reference.name.endsWith("/HEAD"));
  const options = [
    { value: "", label: t("upstream.none") },
    ...remotes.map((reference) => ({
      value: reference.name,
      label: reference.name,
      description: reference.target.slice(0, 7),
    })),
  ];
  return (
    <dialog
      ref={dialog}
      className="git-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!operation.current) onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          if (operation.current || busy || upstream === (branch.upstream ?? "")) return;
          operation.current = true;
          onBusyChange(true);
          setError("");
          try {
            await branchesApi.setUpstream({ path: repositoryPath, branch: branch.name, upstream: upstream || null });
            onClose();
          } catch (cause) {
            setError(String(cause));
          } finally {
            operation.current = false;
            onBusyChange(false);
            onRefresh();
          }
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="git-branch" size={14} />
          </span>
          <div>
            <h2 id={titleId}>{t("upstream.title")}</h2>
            <p>
              <code>{branch.name}</code>
            </p>
          </div>
        </header>
        <fieldset disabled={busy}>
          <div className="search-field">
            {t("pull.upstreamBranch")}
            <SearchSelect
              label={t("pull.upstreamBranch")}
              value={upstream}
              options={options}
              placeholder={t("upstream.search")}
              emptyLabel={t("upstream.none")}
              noResultsLabel={t("upstream.noResults")}
              onChange={setUpstream}
            />
          </div>
          <p className="dialog-note">
            <Icon name="info" size={14} />
            {t("upstream.hint")}
          </p>
          {error && (
            <p className="error" role="alert">
              {message(error)}
            </p>
          )}
          <footer>
            <span className="dialog-spacer" />
            <button type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="primary" disabled={upstream === (branch.upstream ?? "")}>
              {busy ? t("common.pleaseWait") : t("common.save")}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}
