import { useEffect, useId, useRef, useState } from "react";
import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { profileOf, type ProjectProfiles } from "@/core/environments/project-profiles";
import { HostScope } from "@/core/hosting/wording";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import { formatRelativeTime } from "@/core/utils/relative-time";
import type { MergeRequestInboxState } from "../hooks/use-merge-request-inbox";
import type { InboxFilter, InboxProject, MergeRequest, SelectedRequest } from "../types/merge-requests.types";
import type { RuleGroup } from "../types/review.types";
import ClosePage from "./ClosePage";
import MergeRequestList from "./MergeRequestList";
import MergeRequestReview from "./MergeRequestReview";
import OpenByNumber from "./OpenByNumber";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./MergeRequestReview.css";

export default function MergeRequestPage({
  active,
  inbox,
  profiles,
  preferences,
  groups,
  selected,
  onSelect,
  onShow,
  onOpenUrl,
  onSettings,
  onReviewSettings,
  onMerged,
  onCreate,
  onClose,
}: {
  active: boolean;
  inbox: MergeRequestInboxState;
  profiles: ProjectProfiles;
  preferences: EditorPreferences;
  groups: RuleGroup[];
  selected: SelectedRequest | null;
  onSelect: (selected: SelectedRequest | null) => void;
  onShow: (selected: SelectedRequest) => void;
  onOpenUrl: (project: InboxProject, iid: number, url: string | null) => void;
  onSettings: () => void;
  onReviewSettings: () => void;
  onMerged: (project: InboxProject, request: MergeRequest, sourceKept: boolean) => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const titleId = useId();
  const page = useRef<HTMLElement>(null);
  const [filter, setFilter] = useState<InboxFilter>("waiting");
  const [choosing, setChoosing] = useState(false);
  const returning = useRef<string | null>(null);
  const project = selected && inbox.projects?.find(({ clones }) => clones.includes(selected.path));
  const missing = active && !!selected && !project && !inbox.loading && inbox.projects !== null;
  useEffect(() => {
    if (missing) onSelect(null);
  }, [missing, onSelect]);
  useEffect(() => {
    if (selected || !returning.current) return;
    const rows = [...(page.current?.querySelectorAll<HTMLElement>("[data-request]") ?? [])];
    const row = rows.find((element) => element.dataset.request === returning.current);
    (row ?? page.current?.querySelector<HTMLElement>(".merge-request-filters [aria-pressed='true']"))?.focus();
    returning.current = null;
  }, [selected]);
  useEffect(() => {
    if (active && !document.querySelector("dialog[open]") && !page.current?.contains(document.activeElement))
      page.current?.focus({ preventScroll: true });
  }, [active]);
  return (
    <section ref={page} className="merge-request-page" aria-labelledby={titleId} tabIndex={-1} hidden={!active}>
      {selected && project ? (
        <HostScope wording={project.target.provider}>
          <MergeRequestReview
            key={JSON.stringify([project.path, selected.iid, selected.sha])}
            active={active}
            titleId={titleId}
            project={project}
            iid={selected.iid}
            selected={selected}
            groups={groups}
            profile={profileOf(profiles, project.path)}
            preferences={preferences}
            onShow={onShow}
            onSettings={onReviewSettings}
            onBack={() => {
              returning.current = `${project.path} ${selected.iid}`;
              onSelect(null);
            }}
            onOpenUrl={(url) => onOpenUrl(project, selected.iid, url)}
            onMerged={(request, sourceKept) => onMerged(project, request, sourceKept)}
            onClose={onClose}
          />
        </HostScope>
      ) : (
        <>
          <header className="merge-request-page-header">
            <h1 id={titleId}>{t("mergeRequests.title")}</h1>
            <p role="status">
              {inbox.loading
                ? t("common.refreshing")
                : inbox.updatedAt !== null &&
                  t("mergeRequests.updated", { time: formatRelativeTime(inbox.updatedAt, locale) })}
            </p>
            <div className="merge-request-commands">
              {inbox.connected && (
                <>
                  <button
                    type="button"
                    aria-disabled={!inbox.projects?.length}
                    title={
                      inbox.projects?.length
                        ? undefined
                        : t(inbox.projects ? "mergeRequests.noProjects" : "common.loading")
                    }
                    onClick={() => inbox.projects?.length && setChoosing(true)}
                  >
                    <Icon name="search" size={14} />
                    {t("mergeRequests.openByNumber")}
                  </button>
                  <button type="button" onClick={onCreate}>
                    <Icon name="plus" size={14} />
                    {t("mergeRequests.compose.new")}
                  </button>
                </>
              )}
              <button
                type="button"
                aria-disabled={inbox.loading}
                onClick={() => !inbox.loading && void inbox.refresh()}
              >
                <Icon name="refresh-cw" size={14} />
                {t("common.refresh")}
              </button>
              <ClosePage onClose={onClose} />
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
                onOpen={({ project: { path }, request: { iid } }) => onSelect({ path, iid })}
                onRetry={() => void inbox.refresh()}
                onSettings={onSettings}
              />
            )}
          </div>
          {choosing && inbox.projects && (
            <OpenByNumber
              projects={inbox.projects}
              onOpen={(next) => {
                setChoosing(false);
                onSelect(next);
              }}
              onClose={() => setChoosing(false)}
            />
          )}
        </>
      )}
    </section>
  );
}
