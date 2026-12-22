import { Icon } from "@/core/components/icon/WorkspaceControls";
import { folderBasename } from "../utils/clone-helpers";
import { useI18n } from "@/core/i18n/i18n";
import type { CloneDraft } from "../types/repositories.types";

export function CloneLocationFields({
  draft,
  clearError,
  onDraftChange,
  browsing,
  desktop,
  browse,
  parentSuggestions,
  normalizedParent,
  mode,
}: {
  draft: CloneDraft;
  clearError: () => void;
  onDraftChange: (updater: (current: CloneDraft) => CloneDraft) => void;
  browsing: boolean;
  desktop: boolean;
  browse: () => Promise<void>;
  parentSuggestions: string[];
  normalizedParent: string;
  mode: "clone" | "init";
}) {
  const { t } = useI18n();
  return (
    <div className="clone-location-grid">
      <div className="clone-field">
        <label htmlFor="clone-parent">{t("clone.destinationFolder")}</label>
        <div className="clone-browse-row">
          <input
            id="clone-parent"
            type="text"
            required
            value={draft.parent}
            placeholder="/path/to/projects"
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => {
              clearError();
              onDraftChange((current) => ({ ...current, parent: event.target.value }));
            }}
          />
          <button type="button" disabled={browsing || !desktop} onClick={() => void browse()}>
            <Icon name="folder-open" size={13} />
            {t("repository.browseFolders")}
          </button>
        </div>
        {parentSuggestions.length > 0 && (
          <div className="clone-recent-chips">
            <span className="clone-recent-label">{t("clone.recentFolders")}</span>
            {parentSuggestions.map((folder) => {
              const active = normalizedParent === folder;
              return (
                <button
                  key={folder}
                  type="button"
                  className="clone-chip"
                  aria-pressed={active}
                  title={folder}
                  onClick={() => {
                    clearError();
                    onDraftChange((current) => ({ ...current, parent: folder }));
                  }}
                >
                  {folderBasename(folder)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="clone-field">
        <label htmlFor="clone-name">{t(mode === "init" ? "init.projectName" : "clone.folderName")}</label>
        <input
          id="clone-name"
          type="text"
          required
          autoFocus={mode === "init"}
          value={draft.name}
          placeholder="my-repository"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            clearError();
            onDraftChange((current) => ({ ...current, name: event.target.value }));
          }}
        />
      </div>
    </div>
  );
}
