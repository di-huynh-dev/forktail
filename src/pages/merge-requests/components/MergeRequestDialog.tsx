import { useEffect, useId, useRef, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { profileOf, type ProjectProfiles } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { MergeRequestInboxState } from "../hooks/use-merge-request-inbox";
import type { InboxFilter, InboxProject, MergeRequest, SelectedRequest } from "../types/merge-requests.types";
import MergeRequestList from "./MergeRequestList";
import MergeRequestReview from "./MergeRequestReview";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./MergeRequestReview.css";

export default function MergeRequestDialog({
  inbox,
  profiles,
  preferences,
  initial,
  onOpenUrl,
  onSettings,
  onMerged,
  onCreate,
  onClose,
}: {
  inbox: MergeRequestInboxState;
  profiles: ProjectProfiles;
  preferences: EditorPreferences;
  initial: SelectedRequest | null;
  onOpenUrl: (project: InboxProject, iid: number, url: string | null) => void;
  onSettings: () => void;
  onMerged: (project: InboxProject, request: MergeRequest) => void;
  onCreate?: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const titleId = useId();
  const dialog = useModalDialog();
  const [filter, setFilter] = useState<InboxFilter>("waiting");
  const [selected, setSelected] = useState(initial);
  const returning = useRef<string | null>(null);
  const project = selected && inbox.projects?.find(({ clones }) => clones.includes(selected.path));
  const missing = !!selected && !project && !inbox.loading && inbox.projects !== null;
  useEffect(() => {
    if (missing) setSelected(null);
  }, [missing]);
  useEffect(() => {
    if (selected || !returning.current) return;
    const rows = [...(dialog.current?.querySelectorAll<HTMLElement>("[data-request]") ?? [])];
    const row = rows.find((element) => element.dataset.request === returning.current);
    (row ?? dialog.current?.querySelector<HTMLElement>(".merge-request-filters [aria-pressed='true']"))?.focus();
    returning.current = null;
  }, [selected, dialog]);
  return (
    <dialog
      ref={dialog}
      className="git-dialog merge-request-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {selected && project ? (
        <MergeRequestReview
          key={`${project.path} ${selected.iid}`}
          titleId={titleId}
          project={project}
          iid={selected.iid}
          reviewedSha={selected.sha}
          url={selected.url}
          profile={profileOf(profiles, project.path)}
          preferences={preferences}
          onBack={() => {
            returning.current = `${project.path} ${selected.iid}`;
            setSelected(null);
          }}
          onOpenUrl={(url) => onOpenUrl(project, selected.iid, url)}
          onMerged={(request) => onMerged(project, request)}
          onClose={onClose}
        />
      ) : (
        <>
          <header className="dialog-header">
            <span className="dialog-glyph">
              <Icon name="git-pull-request" size={14} />
            </span>
            <div>
              <h2 id={titleId}>{t("mergeRequests.title")}</h2>
              <p role="status">
                {inbox.loading
                  ? t("common.refreshing")
                  : inbox.updatedAt !== null &&
                    t("mergeRequests.updated", { time: formatRelativeTime(inbox.updatedAt, locale) })}
              </p>
            </div>
          </header>
          <div className="merge-request-body">
            {selected ? (
              <Skeleton rows={8} label={t("common.loading")} />
            ) : (
              <MergeRequestList
                connected={inbox.connected}
                projects={inbox.projects}
                filter={filter}
                profiles={profiles}
                onFilter={setFilter}
                onOpen={({ project: { path }, request: { iid } }) => setSelected({ path, iid })}
                onRetry={() => void inbox.refresh()}
                onSettings={onSettings}
              />
            )}
          </div>
          <footer>
            {onCreate && inbox.connected && (
              <button type="button" className="merge-request-new" onClick={onCreate}>
                <Icon name="plus" size={14} />
                {t("mergeRequests.compose.new")}
              </button>
            )}
            <button type="button" aria-disabled={inbox.loading} onClick={() => !inbox.loading && void inbox.refresh()}>
              <Icon name="refresh-cw" size={14} />
              {t("common.refresh")}
            </button>
            <button type="button" data-autofocus onClick={onClose}>
              {t("common.close")}
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
