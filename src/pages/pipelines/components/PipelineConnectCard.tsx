import type { Dispatch, ReactNode, SetStateAction } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import CopyButton from "@/core/components/button/CopyButton";
import { useI18n } from "@/core/i18n/i18n";
import type { PipelineProvider, UnifiedRemote } from "./PipelineShared";

export function PipelineConnectCard({
  quickConnect,
  activeRemote,
  primaryRawRemote,
  connectProvider,
  connectBusy,
  switchConnectProvider,
  detectedProvider,
  connectUrl,
  setConnectUrlTouched,
  setConnectUrl,
  setConnectError,
  connectLoginCommand,
  connectError,
  openSettingsFor,
  unifiedRemotes,
  setConnectProviderTouched,
  rememberUnifiedRemote,
  mappingDetails,
}: {
  quickConnect: (silent?: boolean) => Promise<void>;
  activeRemote: UnifiedRemote | undefined;
  primaryRawRemote: { name: string; host: string; project: string };
  connectProvider: PipelineProvider;
  connectBusy: boolean;
  switchConnectProvider: (next: PipelineProvider) => void;
  detectedProvider: PipelineProvider | null;
  connectUrl: string;
  setConnectUrlTouched: Dispatch<SetStateAction<boolean>>;
  setConnectUrl: Dispatch<SetStateAction<string>>;
  setConnectError: Dispatch<SetStateAction<string | null>>;
  connectLoginCommand: string;
  connectError: string | null;
  openSettingsFor: (provider?: PipelineProvider) => void;
  unifiedRemotes: UnifiedRemote[];
  setConnectProviderTouched: Dispatch<SetStateAction<boolean>>;
  rememberUnifiedRemote: (encoded: string) => void;
  mappingDetails: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="pipelines-empty-stage">
      <form
        className="pipelines-connect-card"
        onSubmit={(event) => {
          event.preventDefault();
          void quickConnect();
        }}
      >
        <div className="pipelines-connect-head">
          <span className="dialog-glyph">
            <Icon name="workflow" size={16} />
          </span>
          <div>
            <h3>{t("pipelines.connectProviderTitle")}</h3>
            {activeRemote ? (
              <p className="pipelines-connect-meta">
                <code>{activeRemote.name}</code>
                <span>·</span>
                <code>
                  {activeRemote.host}/{activeRemote.project}
                </code>
              </p>
            ) : primaryRawRemote ? (
              <p className="pipelines-connect-meta">
                <code>{primaryRawRemote.name}</code>
                <span>·</span>
                <code>
                  {primaryRawRemote.host}/{primaryRawRemote.project}
                </code>
              </p>
            ) : (
              <p>{t("pipelines.connectProviderHint")}</p>
            )}
          </div>
        </div>
        <div
          className="dialog-segments pipelines-connect-segments"
          role="group"
          aria-label={t("settings.pipelines.provider")}
        >
          <button
            type="button"
            aria-pressed={connectProvider === "github"}
            disabled={connectBusy}
            onClick={() => switchConnectProvider("github")}
          >
            <span>GitHub</span>
            {detectedProvider === "github" && (
              <span className="pipelines-detected-pill">{t("pipelines.detected")}</span>
            )}
          </button>
          <button
            type="button"
            aria-pressed={connectProvider === "gitlab"}
            disabled={connectBusy}
            onClick={() => switchConnectProvider("gitlab")}
          >
            <span>GitLab</span>
            {detectedProvider === "gitlab" && (
              <span className="pipelines-detected-pill">{t("pipelines.detected")}</span>
            )}
          </button>
        </div>
        <label className="pipelines-connect-field">
          <span>{t(connectProvider === "github" ? "githubSettings.instanceUrl" : "gitlabSettings.instanceUrl")}</span>
          <input
            type="url"
            required
            disabled={connectBusy}
            value={connectUrl}
            placeholder={connectProvider === "github" ? "https://github.com" : "https://gitlab.com"}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setConnectUrlTouched(true);
              setConnectUrl(event.target.value);
              setConnectError(null);
            }}
          />
          <small>
            {t(connectProvider === "github" ? "pipelines.enterpriseHintGithub" : "pipelines.enterpriseHintGitlab")}
          </small>
        </label>
        <p className="pipelines-connect-hint">
          {t(connectProvider === "github" ? "pipelines.connectHintGithub" : "pipelines.connectHintGitlab")}
        </p>
        {connectLoginCommand && (
          <div className="gitlab-login-command">
            <code>{connectLoginCommand}</code>
            <CopyButton
              value={connectLoginCommand}
              label={t(
                connectProvider === "github" ? "githubSettings.copyLoginCommand" : "gitlabSettings.copyLoginCommand",
              )}
            />
          </div>
        )}
        {connectError && (
          <p className="gitlab-error pipelines-connect-error" role="alert">
            {t(connectError)}
          </p>
        )}
        <div className="pipelines-connect-actions">
          <button type="submit" className="primary" disabled={connectBusy}>
            {t(
              connectBusy
                ? connectProvider === "github"
                  ? "githubSettings.connecting"
                  : "gitlabSettings.connecting"
                : connectProvider === "github"
                  ? "githubSettings.verifyAndConnect"
                  : "gitlabSettings.verifyAndConnect",
            )}
          </button>
          <button type="button" disabled={connectBusy} onClick={() => openSettingsFor(connectProvider)}>
            {t("settings.pipelines.manage")}
          </button>
        </div>
        {unifiedRemotes.length > 1 && (
          <label className="pipelines-connect-switch">
            <span>{t("pipelines.remote")}</span>
            <select
              aria-label={t("pipelines.remote")}
              value={activeRemote ? `${activeRemote.provider}:${activeRemote.name}` : ""}
              onChange={(event) => {
                setConnectError(null);
                setConnectProviderTouched(false);
                setConnectUrlTouched(false);
                rememberUnifiedRemote(event.target.value);
              }}
            >
              {!activeRemote && (
                <option value="" disabled>
                  {t("pipelines.chooseRemote")}
                </option>
              )}
              {unifiedRemotes.map((r) => (
                <option key={`${r.provider}:${r.name}`} value={`${r.provider}:${r.name}`}>
                  {r.name} · {r.host}/{r.project} ({r.provider === "github" ? "GitHub" : "GitLab"})
                </option>
              ))}
            </select>
          </label>
        )}
        {mappingDetails}
      </form>
    </div>
  );
}
