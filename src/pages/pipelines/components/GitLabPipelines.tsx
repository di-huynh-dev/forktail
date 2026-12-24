import { type CSSProperties } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { DisclosureSummary, Icon } from "@/core/components/icon/WorkspaceControls";
import Skeleton from "@/core/components/feedback/Skeleton";
import ResizeHandle from "@/core/components/layout/ResizeHandle";
import { projectUrl } from "@/core/links/web-url";
import { useLayoutValue } from "@/core/preferences/LayoutPreferences";
import GitHubPipelines from "./GitHubPipelines";
import ConfirmDialog from "@/core/components/feedback/ConfirmDialog";
import {
  activeStatus,
  gitlabNotificationPreferences,
  type GitLabNotificationPreferences,
  type Pipeline,
} from "@/core/gitlab/gitlab";
import { updateGitLabPreferences, useGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { updateGitHubPreferences, useGitHubPreferences } from "@/core/github/github-preferences";
import { setPreferredPipelineSettingsProvider } from "./PipelineSettings";
import type { HostProvider } from "@/core/hosting/hosting";
import { ProviderBadge, pipelineRefs } from "./PipelineShared";
import { isPipelineWatched, toggleWatchPipeline, usePipelineWatches } from "../services/gitlab-notifications";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./GitLab.css";
import type { GitRef } from "@/core/types/git.types";
import { saveSelection } from "@/core/hosting/selection";
import { NewPipeline } from "./GitLabNewPipeline";
import { type StageEntry } from "./GitLabStages";
import type { PipelineJumpTarget } from "../types/pipelines.types";
import { useProviderConnect } from "../hooks/use-provider-connect";
import { useGitLabPipelineRuns } from "../hooks/use-gitlab-pipeline-runs";
import { usePipelineRemotes } from "../hooks/use-pipeline-remotes";
import { RemoteMappingForm } from "./RemoteMappingForm";
import { PipelineRemoteFooter } from "./PipelineRemoteFooter";
import { PipelineBell } from "./PipelineBell";
import { PipelineConnectCard } from "./PipelineConnectCard";
import { GitLabPipelineList } from "./GitLabPipelineList";
import { GitLabPipelineDetail } from "./GitLabPipelineDetail";
import { requestNotificationPermission } from "../services/pipeline-alert-delivery";
import type { WatchedPipeline } from "../types/pipeline-watch.types";

export default function GitLabPipelines({
  repositoryPath,
  branch,
  refs,
  visible,
  refreshRevision,
  jumpTarget = null,
  onJumpHandled,
  onSettings,
  onClose,
}: {
  repositoryPath: string;
  branch: string | null;
  refs: GitRef[];
  visible: boolean;
  refreshRevision: number;
  jumpTarget?: PipelineJumpTarget | null;
  onJumpHandled?: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const preferences = useGitLabPreferences();
  const ghPreferences = useGitHubPreferences();
  const notifyPrefs = gitlabNotificationPreferences(preferences);
  const watches = usePipelineWatches();
  const [listSize, setListSize] = useLayoutValue("pipelineListSize");
  const {
    saved,
    savedGh,
    setPickedRemote,
    discoveryError,
    mappingOpen,
    setMappingOpen,
    mappingRemote,
    setMappingRemote,
    mappingTarget,
    setMappingTarget,
    remotesLoaded,
    unifiedRemotes,
    allRawRemotes,
    activeRemote,
    isGitHubActive,
    remote,
    instance,
    connected,
    ghConnected,
    targetKey,
    primaryRawRemote,
    detectedProvider,
  } = usePipelineRemotes({ preferences, repositoryPath, ghPreferences, visible, refreshRevision, jumpTarget });
  const {
    error,
    setError,
    actionError,
    setActionError,
    filter,
    setFilter,
    search,
    setSearch,
    pageNumber,
    setPageNumber,
    setChosen,
    setLogSelection,
    project,
    readBusy,
    writeBusy,
    uncertain,
    newPipeline,
    setNewPipeline,
    cancel,
    setCancel,
    play,
    setPlay,
    bellOpen,
    setBellOpen,
    bellRef,
    focused,
    mounted,
    retryAt,
    finishedDetails,
    rows,
    projectLabel,
    list,
    visibleItems,
    selected,
    detail,
    logJob,
    log,
    busy,
    rateLimited,
    refreshNow,
    choose,
    act,
    actOnJob,
  } = useGitLabPipelineRuns({
    branch,
    visible,
    targetKey,
    remote,
    jumpTarget,
    onJumpHandled,
    connected,
    ghConnected,
    onClose,
    notifyPrefs,
    repositoryPath,
  });
  function rememberUnifiedRemote(encoded: string) {
    const [provider, ...rest] = encoded.split(":");
    const name = rest.join(":");
    if (provider !== "github" && provider !== "gitlab") return;
    setPickedRemote({ provider, remote: name });
    saveSelection(repositoryPath, provider, name);
    setPageNumber(1);
    setChosen(null);
    setLogSelection(null);
    setError(null);
    setActionError(null);
    retryAt.current = 0;
    try {
      if (provider === "github") {
        updateGitHubPreferences((value) => ({
          ...value,
          repositories: {
            ...value.repositories,
            [repositoryPath]: {
              ...value.repositories[repositoryPath],
              remote: name,
              bindings: value.repositories[repositoryPath]?.bindings ?? {},
            },
          },
        }));
      } else {
        updateGitLabPreferences((value) => ({
          ...value,
          repositories: {
            ...value.repositories,
            [repositoryPath]: {
              ...value.repositories[repositoryPath],
              remote: name,
              bindings: value.repositories[repositoryPath]?.bindings ?? {},
            },
          },
        }));
      }
    } catch {
      setError({ code: "storage" });
    }
  }
  const pipeline = detail?.pipeline ?? list?.page.items.find((p) => p.id === selected);
  const pipelineTitle = list?.page.items.find((p) => p.id === selected)?.title;
  const displayedError = actionError ?? error;
  const stages = new Map<string, StageEntry[]>();
  for (const stage of detail?.stages ?? []) stages.set(stage, []);
  const pipelineJobs: StageEntry[] = [
    ...(detail?.jobs ?? []).map((job) => ({ job, trigger: false })),
    ...(detail?.triggers ?? []).map((job) => ({ job, trigger: true })),
  ].sort((a, b) => a.job.id - b.job.id);
  for (const entry of pipelineJobs) {
    const stage = stages.get(entry.job.stage) ?? [];
    stage.push(entry);
    stages.set(entry.job.stage, stage);
  }
  const stageEntries = [...stages];

  const allJobStatuses = pipelineJobs.map(({ job, trigger }) =>
    trigger ? (job.downstream_pipeline?.status ?? job.status) : job.status,
  );

  // Focus job for quick 1-click log open in the empty log state.
  const regularJobs = pipelineJobs.filter((e) => !e.trigger).map((e) => e.job);
  const focusJob =
    regularJobs.find((j) => j.status === "failed") ??
    regularJobs.find((j) => j.status === "running") ??
    regularJobs[0] ??
    null;

  const currentLogJob = logJob ? (detail?.jobs.find((j) => j.id === logJob.id) ?? logJob) : null;
  const hostDisplay = instance
    ? (() => {
        try {
          return new URL(instance).host;
        } catch {
          return instance;
        }
      })()
    : "";
  const repoWatches = watches.watched.filter((entry) => entry.repositoryPath === repositoryPath);
  const otherWatches = watches.watched.filter((entry) => entry.repositoryPath !== repositoryPath);
  const totalWatchCount = watches.watched.length;
  const selectedWatched = !!pipeline && !!targetKey && isPipelineWatched(targetKey, pipeline.id);

  function saveNotifyPrefs(patch: Partial<GitLabNotificationPreferences>) {
    if (patch.os) requestNotificationPermission();
    try {
      updateGitLabPreferences((value) => ({
        ...value,
        notifications: { ...gitlabNotificationPreferences(value), ...patch },
      }));
    } catch {
      setError({ code: "storage" });
    }
  }

  function toggleWatch(item: Pipeline, titleOverride?: string | null) {
    if (!targetKey || !activeStatus(item.status)) return;
    toggleWatchPipeline({
      targetKey,
      repositoryPath,
      target: JSON.parse(targetKey),
      projectLabel,
      pipelineId: item.id,
      iid: item.iid,
      ref: item.ref,
      title: titleOverride ?? item.title ?? null,
      status: item.status,
    });
  }

  function focusWatched(entry: WatchedPipeline) {
    setBellOpen(false);
    if (entry.repositoryPath !== repositoryPath) return;
    setFilter("all");
    setSearch("");
    setPageNumber(1);
    setChosen(entry.pipelineId);
    setLogSelection(null);
  }

  const allConnections: { provider: HostProvider; instance: string }[] = [
    ...ghPreferences.connections.map((c) => ({ provider: "github" as const, instance: c.instance })),
    ...preferences.connections.map((c) => ({ provider: "gitlab" as const, instance: c.instance })),
  ];
  const hasCurrentBinding = Boolean(
    activeRemote &&
    (activeRemote.provider === "github" ? savedGh?.bindings[activeRemote.name] : saved?.bindings[activeRemote.name]),
  );
  const openSettingsFor = (provider?: HostProvider) => {
    if (provider) setPreferredPipelineSettingsProvider(provider);
    onSettings();
  };

  const mappingForm = allRawRemotes.length > 0 && (
    <RemoteMappingForm
      mappingRemote={mappingRemote}
      mappingTarget={mappingTarget}
      repositoryPath={repositoryPath}
      setPickedRemote={setPickedRemote}
      setPageNumber={setPageNumber}
      setChosen={setChosen}
      setError={setError}
      setActionError={setActionError}
      setMappingOpen={setMappingOpen}
      retryAt={retryAt}
      busy={busy}
      setMappingRemote={setMappingRemote}
      allRawRemotes={allRawRemotes}
      setMappingTarget={setMappingTarget}
      allConnections={allConnections}
      hasCurrentBinding={hasCurrentBinding}
      activeRemote={activeRemote}
    />
  );

  const mappingDetails = allRawRemotes.length > 0 && allConnections.length > 0 && (
    <details className="pipeline-mapping">
      <DisclosureSummary>{t("pipelines.mapRemoteTitle")}</DisclosureSummary>
      {mappingForm}
    </details>
  );

  const remoteFooter = activeRemote && (
    <PipelineRemoteFooter
      activeRemote={activeRemote}
      unifiedRemotes={unifiedRemotes}
      busy={busy}
      rememberUnifiedRemote={rememberUnifiedRemote}
      hostDisplay={hostDisplay}
      allRawRemotes={allRawRemotes}
      mappingOpen={mappingOpen}
      setMappingOpen={setMappingOpen}
      mappingForm={mappingForm}
    />
  );

  const {
    connectProvider,
    setConnectProviderTouched,
    connectUrl,
    setConnectUrl,
    setConnectUrlTouched,
    connectBusy,
    connectError,
    setConnectError,
    connectLoginCommand,
    switchConnectProvider,
    quickConnect,
  } = useProviderConnect({
    detectedProvider,
    activeRemote,
    primaryRawRemote,
    repositoryPath,
    setPickedRemote,
    mounted,
    visible,
    remotesLoaded,
    connected,
    ghConnected,
    focused,
  });

  if (isGitHubActive && ghConnected && activeRemote && instance) {
    return (
      <GitHubPipelines
        repositoryPath={repositoryPath}
        remoteName={activeRemote.name}
        remoteProject={activeRemote.project}
        projectUrl={projectUrl(activeRemote, instance)}
        instance={instance}
        branch={branch}
        refs={refs}
        visible={visible}
        refreshRevision={refreshRevision}
        remoteFooter={remoteFooter}
        onClose={onClose}
      />
    );
  }

  return (
    <section className="gitlab-pipelines" aria-label={t("pipelines.title")} hidden={!visible}>
      <header className="pipelines-bar">
        <div className="pipelines-bar-left">
          <button type="button" className="pipelines-back" onClick={onClose} title={t("pipelines.returnToGraph")}>
            <Icon name="arrow-left" size={14} />
            {t("common.graph")}
            <kbd>Esc</kbd>
          </button>
          <span className="pipelines-divider" aria-hidden="true" />
          <div className="pipelines-breadcrumb">
            <h2>{t("pipelines.title")}</h2>
            {activeRemote && <ProviderBadge provider={activeRemote.provider} />}
            {(project?.key === targetKey ? project.value.path_with_namespace : activeRemote?.project) && (
              <>
                <span className="pipelines-slash" aria-hidden="true">
                  /
                </span>
                <span
                  className="pipelines-project"
                  title={project?.key === targetKey ? project.value.path_with_namespace : (activeRemote?.project ?? "")}
                >
                  {project?.key === targetKey ? project.value.path_with_namespace : (activeRemote?.project ?? "")}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="pipelines-bar-actions">
          {(readBusy || list) && (
            <span
              className="pipelines-sync-pill"
              role="status"
              title={
                list && !readBusy
                  ? t("pipelines.updatedAt", {
                      time: list.updated.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
                    })
                  : undefined
              }
            >
              <span className={readBusy ? "pipelines-sync-dot is-busy" : "pipelines-sync-dot"} aria-hidden="true" />
              {readBusy
                ? t("common.refreshing")
                : list?.updated.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <PipelineBell
            bellRef={bellRef}
            totalWatchCount={totalWatchCount}
            bellOpen={bellOpen}
            setBellOpen={setBellOpen}
            repoWatches={repoWatches}
            focusWatched={focusWatched}
            otherWatches={otherWatches}
            notifyPrefs={notifyPrefs}
            saveNotifyPrefs={saveNotifyPrefs}
          />
          <button
            type="button"
            className="icon-button pipelines-bar-icon"
            disabled={busy || !connected || rateLimited}
            onClick={refreshNow}
            aria-label={t("common.refresh")}
            title={t("common.refresh")}
          >
            <Icon name="refresh-cw" size={14} />
          </button>
          <button
            type="button"
            className="primary pipelines-new-btn"
            disabled={busy || !connected || !remote || uncertain || rateLimited}
            title={uncertain ? t("pipelines.refreshBeforeStarting") : undefined}
            onClick={() => {
              setActionError(null);
              setNewPipeline(true);
            }}
          >
            <Icon name="plus" size={13} />
            {t(isGitHubActive ? "github.runWorkflow" : "pipelines.new")}
          </button>
        </div>
      </header>
      {discoveryError && (
        <p className="gitlab-error" role="alert">
          {t(`gitlab.error.${discoveryError.code}`)}
        </p>
      )}
      {displayedError && (
        <div className="gitlab-error" role="alert">
          {t(`gitlab.error.${displayedError.code}`)}
          {displayedError.retryAfter ? ` ${t("pipelines.retryInSeconds", { seconds: displayedError.retryAfter })}` : ""}
          {displayedError.reason && <pre>{displayedError.reason}</pre>}
          <button
            type="button"
            className="icon-button"
            aria-label={t("common.dismissError")}
            onClick={() => {
              setError(null);
              setActionError(null);
            }}
          >
            <Icon name="x" size={12} />
          </button>
        </div>
      )}
      {uncertain && (
        <p className="gitlab-error" role="alert">
          {t("pipelines.startUncertain")}
        </p>
      )}
      {!remotesLoaded && !discoveryError && <Skeleton rows={4} label={t("pipelines.readingRemotes")} />}
      {remotesLoaded && (!activeRemote || (!connected && !ghConnected)) && (
        <PipelineConnectCard
          quickConnect={quickConnect}
          activeRemote={activeRemote}
          primaryRawRemote={primaryRawRemote}
          connectProvider={connectProvider}
          connectBusy={connectBusy}
          switchConnectProvider={switchConnectProvider}
          detectedProvider={detectedProvider}
          connectUrl={connectUrl}
          setConnectUrlTouched={setConnectUrlTouched}
          setConnectUrl={setConnectUrl}
          setConnectError={setConnectError}
          connectLoginCommand={connectLoginCommand}
          connectError={connectError}
          openSettingsFor={openSettingsFor}
          unifiedRemotes={unifiedRemotes}
          setConnectProviderTouched={setConnectProviderTouched}
          rememberUnifiedRemote={rememberUnifiedRemote}
          mappingDetails={mappingDetails}
        />
      )}
      {remote && connected && (
        <div
          className="pipelines-body"
          aria-busy={readBusy}
          style={{ "--pipeline-list-size": `${listSize}%` } as CSSProperties}
        >
          <GitLabPipelineList
            filter={filter}
            branch={branch}
            writeBusy={writeBusy}
            choose={choose}
            search={search}
            setSearch={setSearch}
            rows={rows}
            list={list}
            readBusy={readBusy}
            visibleItems={visibleItems}
            detail={detail}
            finishedDetails={finishedDetails}
            targetKey={targetKey}
            selected={selected}
            setChosen={setChosen}
            setLogSelection={setLogSelection}
            toggleWatch={toggleWatch}
            pageNumber={pageNumber}
            busy={busy}
            setPageNumber={setPageNumber}
            remoteFooter={remoteFooter}
          />
          <ResizeHandle
            className="pipelines-resizer"
            label={t("layout.pipelineListWidth")}
            orientation="vertical"
            value={listSize}
            min={15}
            max={50}
            onChange={setListSize}
          />
          <GitLabPipelineDetail
            selected={selected}
            list={list}
            pipeline={pipeline}
            readBusy={readBusy}
            pipelineTitle={pipelineTitle}
            selectedWatched={selectedWatched}
            toggleWatch={toggleWatch}
            busy={busy}
            rateLimited={rateLimited}
            setCancel={setCancel}
            act={act}
            instance={instance}
            projectUrl={activeRemote ? projectUrl(activeRemote, instance) : null}
            allJobStatuses={allJobStatuses}
            detail={detail}
            stageEntries={stageEntries}
            logJob={logJob}
            setLogSelection={setLogSelection}
            targetKey={targetKey}
            setPlay={setPlay}
            actOnJob={actOnJob}
            currentLogJob={currentLogJob}
            log={log}
            refreshNow={refreshNow}
            focusJob={focusJob}
          />
        </div>
      )}
      {newPipeline && remote && (
        <NewPipeline
          repositoryPath={repositoryPath}
          remote={remote.name}
          refs={pipelineRefs(refs, remote.name)}
          branch={branch}
          busy={busy}
          error={actionError}
          projectUrl={project?.key === targetKey ? project.value.web_url : null}
          instance={instance!}
          onClose={() => setNewPipeline(false)}
          onRun={(ref, variables) => void act("create", null, ref, variables)}
        />
      )}
      {play && (
        <ConfirmDialog
          title={t("pipelines.job.playConfirmTitle")}
          description={t("pipelines.job.playConfirm", { name: play.name, stage: play.stage })}
          confirm={t("pipelines.job.playConfirmAction")}
          busy={busy}
          onClose={() => setPlay(null)}
          onConfirm={() => void actOnJob("play", play)}
        />
      )}
      {cancel && (
        <ConfirmDialog
          title={t("pipelines.cancel")}
          description={t("pipelines.cancelConfirm", { id: cancel.iid ?? cancel.id, ref: cancel.ref })}
          confirm={t("pipelines.cancel")}
          busy={busy}
          onClose={() => setCancel(null)}
          onConfirm={() => void act("cancel", cancel.id)}
        />
      )}
    </section>
  );
}
