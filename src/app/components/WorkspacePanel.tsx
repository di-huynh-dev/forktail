import { useEffect, useId, useMemo, useRef, useState } from "react";
import { showToast } from "@/core/components/feedback/Toasts";
import { loadProjectProfiles } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import { openInExternalEditor, openInExternalTerminal } from "@/core/services/external-tools";
import { openLink } from "@/core/links/open-link";
import { staleStashes, useStashReminders } from "@/core/git/stale-stashes";
import { worktreeFamily } from "@/core/git/worktrees";
import { HostScope } from "@/core/hosting/wording";
import { useGitPreferences } from "@/core/preferences/git-preferences";
import gitApi from "@/core/services/git.api";
import type { RepositoryView } from "@/core/types/git.types";
import Dashboard from "@/pages/dashboard/components/Dashboard";
import PullProjects from "@/pages/dashboard/components/PullProjects";
import type {
  DashboardEditor,
  DashboardRepository,
  DashboardRow,
  DashboardSection,
  DashboardView,
  PullItem,
  RowActions,
} from "@/pages/dashboard/types/dashboard.types";
import { healthOf } from "@/pages/dashboard/utils/health";
import { initialView } from "@/pages/dashboard/utils/shown";
import MergeRequestRows from "@/pages/merge-requests/components/MergeRequestRows";
import ReviewCell from "@/pages/merge-requests/components/ReviewCell";
import type { MergeRequestInboxState } from "@/pages/merge-requests/hooks/use-merge-request-inbox";
import type { InboxEntry } from "@/pages/merge-requests/types/merge-requests.types";
import { reviewsOf } from "@/pages/merge-requests/utils/reviews";
import PipelineOverviewCell from "@/pages/pipelines/components/PipelineOverviewCell";
import { usePipelineOverview, type ProjectPipelines } from "@/pages/pipelines/hooks/use-pipeline-overview";
import { pipelineSummary, type BranchPipeline } from "@/pages/pipelines/utils/pipeline-overview";
import { useRepositoryStatuses } from "@/pages/repositories/hooks/use-repository-statuses";
import { useWorkspaceFetch } from "../hooks/use-workspace-fetch";
import type { WorkspaceRequest } from "../utils/workspace-commands";
import { fetchSummary } from "../utils/workspace-fetch";
import { distinctSections, folderHints, networkNotice } from "../utils/workspace-rows";

const errorText = (cause: unknown) => String(cause).replace(/^Error: /, "");

export function WorkspacePanel({
  active,
  sections,
  profilesRevision,
  editors,
  request,
  inbox,
  isBusy,
  onRequestHandled,
  onOperation,
  onRefreshPath,
  onOpen,
  onOpenPipeline,
  onShow,
  onOpenRequest,
  onAdd,
  onOpenRepository,
  onConnect,
  onLocate,
  onRemove,
}: {
  active: boolean;
  sections: DashboardSection[];
  profilesRevision: unknown;
  editors: DashboardEditor[];
  request: WorkspaceRequest | null;
  inbox: MergeRequestInboxState;
  isBusy: (path: string) => boolean;
  onRequestHandled: () => void;
  onOperation: (path: string, busy: boolean) => void;
  onRefreshPath: (path: string) => void;
  onOpen: (path: string) => void;
  onOpenPipeline: (path: string, pipelineId: number) => void;
  onShow: (path: string, view: RepositoryView) => void;
  onOpenRequest: (path: string, iid: number) => void;
  onAdd: (group: string | null) => void;
  onOpenRepository: () => void;
  onConnect: () => void;
  onLocate: (path: string) => void;
  onRemove: (path: string) => void;
}) {
  const { t, message } = useI18n();
  const listId = useId();
  const [view, setView] = useState<DashboardView>(initialView);
  const [toggled, setToggled] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [pulling, setPulling] = useState<string[] | null>(null);
  const profiles = useMemo(() => loadProjectProfiles(), [active, profilesRevision]);

  const reminders = useStashReminders();
  const { stashReminderDays } = useGitPreferences();

  const all = sections.flatMap(({ repositories }) => repositories);
  const { statuses, updatedAt, read, readAll } = useRepositoryStatuses({
    paths: all.map(({ path }) => path),
    active,
  });
  const listed = distinctSections(sections, statuses);
  const repositories = listed.flatMap((section) => section.repositories);
  const paths = repositories.map(({ path }) => path);
  const hints = folderHints(repositories);
  const nameOf = (path: string) => all.find((repository) => repository.path === path)?.name ?? path;

  const pipelines = usePipelineOverview({
    repositories: paths.map((path) => ({
      path,
      branch: statuses[path]?.branch ?? null,
      upstream: statuses[path]?.upstream ?? null,
    })),
    profiles,
    active,
  });
  const reviews = reviewsOf(inbox.projects, paths, profiles);
  const { fetching, errors, fetchPaths } = useWorkspaceFetch({
    statuses,
    read,
    nameOf,
    isBusy,
    onOperation,
    onRefreshPath,
  });

  const fail = (cause: unknown) => showToast({ text: message(errorText(cause)), error: true });
  const openPipeline = (path: string, project: ProjectPipelines, pipeline: BranchPipeline) => {
    if (project.provider === "gitlab") onOpenPipeline(path, pipeline.id);
    else
      openLink({
        provider: project.provider,
        url: pipeline.url,
        instance: project.instance,
        project: project.url,
        page: `actions/runs/${pipeline.id}`,
      });
  };
  const openRequest = ({ project, request }: InboxEntry) => onOpenRequest(project.path, request.iid);

  async function fetchShown(targets: string[]) {
    const several = targets.length > 1;
    if (several && progress) {
      showToast({ text: t("dashboard.fetchingCount", progress) });
      return;
    }
    if (several) setProgress({ done: 0, total: targets.length });
    const { results } = await fetchPaths(targets, (done, total) => {
      if (several) setProgress({ done, total });
    });
    if (several) setProgress(null);
    const { error, title, text } = fetchSummary(results, t);
    const [only] = results;
    if (results.length === 1 && only.error && error)
      showToast({ error, title: t("groups.fetchFailedIn", { name: only.name }), text: message(only.error) });
    else if (results.length) showToast({ error, title, text });
    else showToast({ text: t(targets.some(isBusy) ? "dashboard.busy" : "dashboard.nothingToFetch") });
  }

  async function check(targets: string[], onProgress: (done: number, total: number) => void) {
    const { failed } = await fetchPaths(targets, onProgress);
    const known = await read(targets);
    return targets.map((path) => ({
      path,
      name: nameOf(path),
      busy: isBusy(path),
      fetchError: failed[path] ?? null,
      status: known[path] ?? null,
    }));
  }

  async function pull({ path, branch, source, head, upstream }: PullItem) {
    if (isBusy(path)) return "dashboard.busy";
    onOperation(path, true);
    const error = await gitApi.fastForward({ path, branch, source, head, upstream }).then(() => null, errorText);
    onOperation(path, false);
    onRefreshPath(path);
    await read([path]);
    return error;
  }

  const changeView = (change: Partial<DashboardView>) => {
    if (change.filter && change.filter !== view.filter) setToggled([]);
    setView((current) => ({ ...current, ...change }));
  };
  const handle = useRef((_: WorkspaceRequest) => {});
  handle.current = ({ action }) => {
    if (action === "fetch") void fetchShown(paths);
    else if (action === "pull") setPulling(paths);
    else changeView({ ...initialView, filter: action });
  };
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (!request || handled.current === request.id) return;
    handled.current = request.id;
    handle.current(request);
    onRequestHandled();
  }, [request, onRequestHandled]);

  const rowOf = ({ path, name }: DashboardRepository): DashboardRow => {
    const status = statuses[path] ?? null;
    const project = pipelines.connected ? pipelines.projects[path] : null;
    const review = inbox.connected ? reviews[path] : null;
    const failed = project?.newest
      ? new Set(pipelineSummary(project.newest, Date.now()).failed.map(({ branch }) => branch)).size
      : null;
    const entries = review?.entries ?? null;
    const expanded = !!entries?.length && (view.filter === "review") !== toggled.includes(path);
    const id = `${listId}-${paths.indexOf(path)}`;
    const shared = status?.commonDir;
    const first = !shared || paths.find((other) => statuses[other]?.commonDir === shared) === path;
    const stale = staleStashes(first ? (status?.stashes ?? []) : [], {
      days: stashReminderDays,
      now: Date.now(),
      reminder: shared ? reminders[worktreeFamily(shared)] : undefined,
    });
    const fetchError = errors[path] ?? null;
    const unread = (source: { error: string | null } | null | undefined) =>
      !status?.problem && (source === undefined || (!!source && !source.error));
    return {
      path,
      name,
      hint: hints[path] ?? null,
      status,
      failed: failed ?? (unread(project) ? null : 0),
      reviews: entries?.length ?? (unread(review) ? null : 0),
      unknown: [
        ...(project?.error && !project.newest ? (["pipelines"] as const) : []),
        ...(review?.error && !entries ? (["review"] as const) : []),
      ],
      fetching: fetching.has(path),
      fetchError,
      fetchFailed: !status?.problem && (!!fetchError || !!status?.lastFetch?.failed),
      health: healthOf({ status, fetchError, stale, now: Date.now() }),
      pipeline: (
        <PipelineOverviewCell
          repository={name}
          project={project}
          onOpen={(pipeline) => project && openPipeline(path, project, pipeline)}
        />
      ),
      review: (
        <HostScope wording={review?.provider ?? inbox.wording}>
          <ReviewCell
            repository={name}
            reviews={review}
            expanded={expanded}
            controls={id}
            onToggle={() =>
              setToggled((open) => (open.includes(path) ? open.filter((entry) => entry !== path) : [...open, path]))
            }
          />
        </HostScope>
      ),
      details: expanded ? (
        <MergeRequestRows id={id} label={t("dashboard.requestsOf", { name })} entries={entries} onOpen={openRequest} />
      ) : null,
    };
  };

  const actions: RowActions = {
    onOpen,
    onEditor: (path, editor) => void openInExternalEditor(path, undefined, editor.command).catch(fail),
    onTerminal: (path) => void openInExternalTerminal(path).catch(fail),
    onFetch: (targets) => void fetchShown(targets),
    onPull: setPulling,
    onShow,
    onCopyCommand: (command) =>
      void navigator.clipboard.writeText(command).then(
        () => showToast({ text: t("sidebar.commandCopied") }),
        () => showToast({ text: t("copy.failed"), error: true }),
      ),
    onCopyPath: (path) =>
      void navigator.clipboard.writeText(path).then(
        () => showToast({ text: t("file.pathCopied") }),
        () => showToast({ text: t("file.error.copyPathFailed"), error: true }),
      ),
    onLocate,
    onRemove,
    onRetry: (path) => void read([path]),
  };

  return (
    <>
      <div className="workspace-page" hidden={!active}>
        <Dashboard
          active={active}
          groups={listed.map(({ id, name, repositories }) => ({ id, name, rows: repositories.map(rowOf) }))}
          view={view}
          updatedAt={updatedAt}
          connected={{ pipelines: pipelines.connected, review: inbox.connected }}
          notice={networkNotice([
            ...Object.values(pipelines.projects).map((project) => project?.error),
            ...Object.values(reviews).map((review) => review?.error),
          ])}
          progress={progress}
          editors={editors}
          actions={actions}
          onView={changeView}
          onRefresh={() => {
            void readAll();
            void pipelines.refresh();
            void inbox.refresh();
          }}
          onAdd={() => onAdd(view.group)}
          onOpenRepository={onOpenRepository}
          onPull={setPulling}
          onConnect={onConnect}
        />
      </div>
      {pulling && (
        <PullProjects
          count={pulling.length}
          check={(onProgress) => check(pulling, onProgress)}
          pull={pull}
          onOpen={(path) => {
            setPulling(null);
            onOpen(path);
          }}
          onClose={() => setPulling(null)}
        />
      )}
    </>
  );
}
