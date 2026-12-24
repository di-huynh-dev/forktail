import { useEffect, useState, type ReactNode } from "react";
import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { SearchSelect } from "@/core/components/select/SearchSelect";
import { stageOf, type ProjectProfile } from "@/core/environments/project-profiles";
import { useI18n } from "@/core/i18n/i18n";
import type { HostTarget } from "@/core/hosting/hosting";
import { HostScope, type HostWording } from "@/core/hosting/wording";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import { useComposer, type ComposerState } from "../hooks/use-composer";
import type { ComposeOpen, ComposeStart } from "../types/compose.types";
import { compareUrl, composeWarnings } from "../utils/compose";
import ComposerCommits from "./ComposerCommits";
import ComposerConfirm from "./ComposerConfirm";
import ComposerConnect from "./ComposerConnect";
import ComposerFiles from "./ComposerFiles";
import ComposerForm from "./ComposerForm";
import ComposerNotice from "./ComposerNotice";

const views = ["overview", "commits", "files"] as const;

export type ComposerStatus = { dirty: boolean; busy: boolean; wording: HostWording };

type ViewProps = {
  titleId: string;
  name: string;
  projectField: ReactNode;
  start: ComposeStart;
  profile: ProjectProfile | null;
  preferences: EditorPreferences;
  onOpen: (request: ComposeOpen) => void;
  onOpenUrl: (url: string, target: HostTarget) => void;
  onSettings: (wording: HostWording) => void;
  onPush?: () => void;
  onCancel: () => void;
};

export default function ComposerBody({
  path,
  onState,
  onCreated,
  ...view
}: ViewProps & {
  path: string;
  onState: (state: ComposerStatus) => void;
  onCreated: (request: ComposeOpen) => void;
}) {
  const composer = useComposer({ path, start: view.start, profile: view.profile, onCreated });
  const { dirty, phase, wording } = composer;
  const busy = phase === "sending";
  useEffect(() => onState({ dirty, busy, wording }), [dirty, busy, wording, onState]);
  return (
    <HostScope wording={wording}>
      <ComposerView {...view} composer={composer} />
    </HostScope>
  );
}

function ComposerView({
  composer,
  titleId,
  name,
  projectField,
  start,
  profile,
  preferences,
  onOpen,
  onOpenUrl,
  onSettings,
  onPush,
  onCancel,
}: ViewProps & { composer: ComposerState }) {
  const { t } = useI18n();
  const { target, source, targetBranch, preview, block, phase, existing, wording } = composer;
  const [view, setView] = useState<(typeof views)[number]>("overview");
  const [confirming, setConfirming] = useState(false);
  const busy = phase === "sending";
  const openSettings = () => onSettings(wording);

  const comparison = preview?.comparison ?? null;
  const warnings = preview ? composeWarnings(preview, profile, composer.local) : [];
  const production = !!targetBranch && stageOf(profile, targetBranch) === "production";
  const project = preview?.project.path_with_namespace ?? composer.remote?.project ?? name;
  const createLabel = t(composer.draft ? "mergeRequests.compose.createDraft" : "mergeRequests.compose.create");
  const status = busy
    ? "sending"
    : phase === "unknown"
      ? "unknown"
      : composer.error
        ? "error"
        : composer.resolving || block === "loading"
          ? "loading"
          : existing.length
            ? "existing"
            : (block ?? (composer.failure ? "failed" : "ready"));
  const openCompare = () => {
    const url = preview && target && compareUrl(preview, target);
    if (url && target) onOpenUrl(url, target);
  };
  const branchField = (kind: "source" | "target", value: string | null, onChange: (branch: string) => void) => {
    const label = t(`mergeRequests.compose.${kind}`);
    const names = composer.branches ?? [];
    const options = names.map((branch) => ({
      value: branch.name,
      label: branch.name,
      description: branch.protected ? t("mergeRequests.compose.protected") : undefined,
    }));
    if (value && !names.some((branch) => branch.name === value))
      options.unshift({ value, label: value, description: undefined });
    return (
      <div className="composer-field">
        <span aria-hidden="true">{label}</span>
        <SearchSelect
          label={label}
          value={value ?? ""}
          options={options}
          placeholder={t("mergeRequests.compose.findBranch")}
          emptyLabel={t("mergeRequests.compose.chooseBranch")}
          noResultsLabel={t("mergeRequests.compose.noBranches")}
          disabled={phase !== "idle" || !target}
          onChange={onChange}
        />
      </div>
    );
  };
  return (
    <>
      <header className="dialog-header merge-request-header">
        <span className="dialog-glyph">
          <Icon name="git-pull-request" size={14} />
        </span>
        <div>
          <h2 id={titleId}>{t("mergeRequests.compose.title")}</h2>
          <p>
            {project}
            {target && ` · ${new URL(target.instance).host} · ${target.remote}`}
          </p>
        </div>
        {target && (
          <div className="dialog-segments" role="group" aria-label={t("mergeRequests.view")}>
            {views.map((item) => (
              <button key={item} type="button" aria-pressed={item === view} onClick={() => setView(item)}>
                {t(`mergeRequests.compose.view.${item}`)}
                {item === "commits" && comparison && ` ${comparison.commits.length}`}
                {item === "files" && comparison && ` ${comparison.files.length}${comparison.partial ? "+" : ""}`}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="composer-branches">
        {projectField}
        {(composer.remotes?.length ?? 0) > 1 && (
          <label className="composer-field composer-remote">
            <span>{t("mergeRequests.compose.remote")}</span>
            <select
              value={composer.remote?.name ?? ""}
              disabled={phase !== "idle"}
              onChange={(event) => composer.chooseRemote(event.target.value)}
            >
              {!composer.remote && <option value="">{t("mergeRequests.compose.chooseRemote")}</option>}
              {composer.remotes?.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {branchField("source", source, composer.chooseSource)}
        <span className="composer-arrow" aria-hidden="true">
          →
        </span>
        {branchField("target", targetBranch, composer.chooseTarget)}
      </div>
      {!composer.remotes && !composer.error && <Skeleton rows={6} label={t("common.loading")} />}
      {composer.remotes && !target && (
        <div className="merge-request-body">
          <ComposerConnect remotes={composer.remotes} remote={composer.remote} onSettings={openSettings} />
        </div>
      )}
      {(target || composer.error) && (
        <ComposerNotice
          composer={composer}
          promotion={!!start.promotion}
          onPush={onPush}
          onSettings={openSettings}
          onCompare={preview ? openCompare : undefined}
          onOpen={(request) => target && onOpen({ target, project, request, sha: null })}
        />
      )}
      {target && (
        <div className="merge-request-body" data-view={view === "files" ? "changes" : undefined}>
          {view === "overview" && (
            <ComposerForm
              composer={composer}
              profile={profile}
              warnings={warnings}
              onShowFiles={() => setView("files")}
            />
          )}
          {view !== "overview" && !comparison && (
            <div className="merge-request-empty">
              <p>
                {t(status === "loading" ? "mergeRequests.compose.status.loading" : "mergeRequests.compose.noPreview")}
              </p>
            </div>
          )}
          {view === "commits" && comparison && (
            <ComposerCommits comparison={comparison} targetBranch={targetBranch ?? ""} />
          )}
          {view === "files" && comparison && (
            <ComposerFiles comparison={comparison} preferences={preferences} onCompare={openCompare} />
          )}
        </div>
      )}
      <footer>
        <p className="merge-request-block" id={`${titleId}-status`} role="status">
          {target && (
            <>
              {t(`mergeRequests.compose.status.${status}`)}
              {status === "ready" && warnings.length > 0 && (
                <> · {t("mergeRequests.compose.warningCount", { count: warnings.length })}</>
              )}
              {source && targetBranch && (
                <span className="composer-pair">
                  {project} · <code>{source}</code> → <code>{targetBranch}</code>
                </span>
              )}
            </>
          )}
        </p>
        {target && (
          <button type="button" aria-disabled={phase !== "idle"} onClick={() => phase === "idle" && composer.recheck()}>
            <Icon name="refresh-cw" size={14} />
            {t("mergeRequests.compose.recheck")}
          </button>
        )}
        <button type="button" aria-disabled={busy} onClick={onCancel}>
          {t("common.cancel")}
        </button>
        <button
          type="button"
          className="primary"
          aria-disabled={!composer.canCreate}
          aria-describedby={`${titleId}-status`}
          onClick={() => composer.canCreate && (production ? setConfirming(true) : void composer.create())}
        >
          <Icon name="git-pull-request" size={14} />
          {busy ? t("mergeRequests.compose.status.sending") : createLabel}
        </button>
      </footer>
      {confirming && source && targetBranch && (
        <ComposerConfirm
          project={project}
          source={source}
          target={targetBranch}
          title={composer.title}
          commits={comparison?.commits.length ?? 0}
          warnings={warnings}
          profile={profile}
          confirm={createLabel}
          onConfirm={() => {
            setConfirming(false);
            void composer.create();
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}
