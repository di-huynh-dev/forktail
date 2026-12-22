import { Icon } from "@/core/components/icon/WorkspaceControls";
import CloneForm from "@/pages/repositories/components/CloneForm";
import type { CloneDraft, StartCloneParams } from "@/pages/repositories/types/repositories.types";
import StartPage from "@/pages/repositories/components/StartPage";
import { cloneName, type ActiveCloneJob } from "@/pages/repositories/utils/clone-helpers";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, SetStateAction } from "react";
import type { RecentRepository, Repository, RepositoryTabsState } from "@/pages/repositories/utils/repository-session";
import type { TabStatus } from "@/pages/repositories/components/RepositoryTabs";

export function StartPanel({
  dropping,
  busy,
  openMode,
  setOpenMode,
  activeClone,
  setCloneError,
  desktop,
  openRepository,
  openingBusy,
  restoring,
  session,
  recent,
  cloneDraft,
  setCloneDraft,
  cloneError,
  startClone,
  cancelActiveClone,
  repository,
  setShowOpen,
  acceptRepository,
  tabStatus,
  activate,
  setRecent,
  error,
}: {
  dropping: boolean;
  busy: boolean;
  openMode: "open" | "clone" | "init";
  setOpenMode: Dispatch<SetStateAction<"open" | "clone" | "init">>;
  activeClone: ActiveCloneJob | null;
  setCloneError: Dispatch<SetStateAction<string>>;
  desktop: boolean;
  openRepository: (browse: boolean, requestedPath?: string) => Promise<void>;
  openingBusy: boolean;
  restoring: boolean;
  session: RepositoryTabsState;
  recent: RecentRepository[];
  cloneDraft: CloneDraft;
  setCloneDraft: Dispatch<SetStateAction<CloneDraft>>;
  cloneError: string;
  startClone: (params: StartCloneParams) => Promise<void>;
  cancelActiveClone: () => void;
  repository: Repository | null;
  setShowOpen: Dispatch<SetStateAction<boolean>>;
  acceptRepository: (result: Repository, requestedPath?: string) => void;
  tabStatus: Record<string, TabStatus>;
  activate: (path: string) => void;
  setRecent: Dispatch<SetStateAction<RecentRepository[]>>;
  error: string;
}) {
  const { t, message } = useI18n();
  return (
    <section
      className={`open-panel${dropping ? " open-panel-dropping" : ""}`}
      aria-labelledby="open-title"
      aria-busy={busy}
    >
      <div className={`start-header${openMode !== "open" ? " is-form" : ""}`}>
        {openMode !== "open" && (
          <button
            className="icon-button"
            disabled={busy}
            aria-label={t("start.back")}
            title={t("start.back")}
            onClick={() => setOpenMode("open")}
          >
            <Icon name="arrow-left" />
          </button>
        )}
        <h1 id="open-title">
          {t(
            openMode === "init"
              ? "init.title"
              : openMode === "clone"
                ? activeClone
                  ? "clone.cloning"
                  : "clone.fromUrl"
                : "start.title",
          )}
        </h1>
        {openMode === "open" ? (
          <div className="start-actions" role="group" aria-label={t("common.repository")}>
            <button disabled={busy} aria-pressed={false} onClick={() => setOpenMode("init")}>
              <Icon name="file-plus" size={14} />
              {t("init.action")}
            </button>
            <button
              disabled={busy}
              aria-pressed={false}
              onClick={() => {
                setCloneError("");
                setOpenMode("clone");
              }}
            >
              <Icon name="arrow-down-to-line" size={14} />
              {activeClone ? t("clone.cloning") : t("start.clone")}
            </button>
            <button
              className="primary"
              disabled={busy || !desktop}
              onClick={() => {
                setOpenMode("open");
                void openRepository(true);
              }}
            >
              <Icon name="folder-open" size={14} />
              {openingBusy ? t("repository.opening") : t("start.openFolder")}
            </button>
          </div>
        ) : !(openMode === "clone" && activeClone) ? (
          <div className="mode-switch" role="group" aria-label={t("common.repository")}>
            <button type="button" aria-pressed={openMode === "clone"} onClick={() => setOpenMode("clone")}>
              <Icon name="arrow-down-to-line" size={13} />
              {t("start.clone")}
            </button>
            <button type="button" aria-pressed={openMode === "init"} onClick={() => setOpenMode("init")}>
              <Icon name="file-plus" size={13} />
              {t("init.action")}
            </button>
          </div>
        ) : null}
      </div>
      {restoring ? (
        <p className="intro" role="status">
          {t("session.restoring")}
        </p>
      ) : openMode !== "open" ? (
        <CloneForm
          mode={openMode}
          desktop={desktop}
          recentPaths={[...session.tabs.map((tab) => tab.repository.path), ...recent.map((entry) => entry.path)]}
          activeClone={activeClone}
          draft={cloneDraft}
          onDraftChange={setCloneDraft}
          error={cloneError}
          onClearError={() => setCloneError("")}
          onStartClone={(params) => void startClone(params)}
          onCancelClone={cancelActiveClone}
          onContinueInBackground={repository ? () => setShowOpen(false) : null}
          onBack={() => setOpenMode("open")}
          onOpen={acceptRepository}
        />
      ) : (
        <>
          <StartPage
            recent={recent}
            tabs={session.tabs}
            status={tabStatus}
            busy={busy}
            desktop={desktop}
            onOpen={(target) => void openRepository(false, target)}
            onActivate={activate}
            onClone={(url) => {
              setCloneError("");
              setCloneDraft((current) => ({ ...current, url, name: cloneName(url) }));
              setOpenMode("clone");
            }}
            onRemove={(target) => setRecent((current) => current.filter((item) => item.path !== target))}
          />
          {!desktop && <p className="notice">{t("repository.openDesktopAppHint")}</p>}
          {error && (
            <div className="error" id="open-error" role="alert">
              <strong>{t("repository.error.openFailed")}</strong>
              <p>{message(error)}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
