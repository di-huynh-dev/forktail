import { useId, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import ConfirmDialog from "@/core/components/feedback/ConfirmDialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { SearchSelect } from "@/core/components/select/SearchSelect";
import { profileOf, type ProjectProfiles } from "@/core/environments/project-profiles";
import type { HostTarget } from "@/core/hosting/hosting";
import { HostScope, type HostWording } from "@/core/hosting/wording";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import type { ComposeOpen, ComposeStart } from "../types/compose.types";
import ComposerBody, { type ComposerStatus } from "./ComposerBody";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./MergeRequestReview.css";
import "./MergeRequestComposer.css";

function DiscardDialog({ onConfirm, onClose }: { onConfirm: () => void; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <ConfirmDialog
      title={t("mergeRequests.compose.discardTitle")}
      description={t("mergeRequests.compose.discardHint")}
      confirm={t("mergeRequests.compose.discard")}
      busy={false}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

const untouched: ComposerStatus = { dirty: false, busy: false, wording: "both" };

export default function MergeRequestComposer({
  start,
  projects,
  profiles,
  preferences,
  onOpen,
  onCreated,
  onOpenUrl,
  onSettings,
  onClose,
}: {
  start: ComposeStart;
  projects: { path: string; name: string }[];
  profiles: ProjectProfiles;
  preferences: EditorPreferences;
  onOpen: (request: ComposeOpen) => void;
  onCreated: (request: ComposeOpen) => void;
  onOpenUrl: (url: string, target: HostTarget) => void;
  onSettings: (wording: HostWording) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const dialog = useModalDialog();
  const [path, setPath] = useState(start.path);
  const [state, setState] = useState(untouched);
  const [discard, setDiscard] = useState<{ run: () => void } | null>(null);
  const leave = (run: () => void) => {
    if (state.busy) return;
    if (state.dirty) setDiscard({ run });
    else run();
  };
  const project = (
    <div className="composer-field composer-project">
      <span aria-hidden="true">{t("mergeRequests.project")}</span>
      <SearchSelect
        label={t("mergeRequests.project")}
        value={path ?? ""}
        options={projects.map((item) => ({ value: item.path, label: item.name, description: item.path }))}
        placeholder={t("mergeRequests.compose.findProject")}
        emptyLabel={t("mergeRequests.compose.chooseProject")}
        noResultsLabel={t("mergeRequests.compose.noProjects")}
        disabled={state.busy}
        onChange={(next) => next !== path && leave(() => setPath(next))}
      />
    </div>
  );
  return (
    <dialog
      ref={dialog}
      className="git-dialog merge-request-dialog merge-request-composer"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        leave(onClose);
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {path ? (
        <ComposerBody
          key={path}
          titleId={titleId}
          path={path}
          name={projects.find((item) => item.path === path)?.name ?? path}
          projectField={project}
          start={path === start.path ? start : { path }}
          profile={profileOf(profiles, path)}
          preferences={preferences}
          onState={setState}
          onOpen={(request) => leave(() => onOpen(request))}
          onCreated={onCreated}
          onOpenUrl={onOpenUrl}
          onSettings={onSettings}
          onPush={
            start.push && path === start.path
              ? () =>
                  leave(() => {
                    onClose();
                    start.push?.();
                  })
              : undefined
          }
          onCancel={() => leave(onClose)}
        />
      ) : (
        <>
          <header className="dialog-header">
            <span className="dialog-glyph">
              <Icon name="git-pull-request" size={14} />
            </span>
            <h2 id={titleId}>{t("mergeRequests.compose.title")}</h2>
          </header>
          <div className="composer-branches">{project}</div>
          <div className="merge-request-body">
            <div className="merge-request-empty">
              <p>{t("mergeRequests.compose.chooseProjectHint")}</p>
            </div>
          </div>
          <footer>
            <button type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
          </footer>
        </>
      )}
      {discard && (
        <HostScope wording={state.wording}>
          <DiscardDialog
            onConfirm={() => {
              setDiscard(null);
              setState(untouched);
              discard.run();
            }}
            onClose={() => setDiscard(null)}
          />
        </HostScope>
      )}
    </dialog>
  );
}
