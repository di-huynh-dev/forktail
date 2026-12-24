import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { HostRemote } from "@/core/hosting/hosting";
import { ProviderBadge } from "./PipelineShared";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";

export function PipelineRemoteFooter({
  activeRemote,
  unifiedRemotes,
  busy,
  rememberUnifiedRemote,
  hostDisplay,
  allRawRemotes,
  mappingOpen,
  setMappingOpen,
  mappingForm,
}: {
  activeRemote: HostRemote;
  unifiedRemotes: HostRemote[];
  busy: boolean;
  rememberUnifiedRemote: (encoded: string) => void;
  hostDisplay: string;
  allRawRemotes: { name: string; host: string; project: string }[];
  mappingOpen: boolean;
  setMappingOpen: Dispatch<SetStateAction<boolean>>;
  mappingForm: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <>
      <div className="pipelines-remote-pill" title={`${activeRemote.name} · ${activeRemote.instance}`}>
        <ProviderBadge provider={activeRemote.provider} />
        {unifiedRemotes.length > 1 ? (
          <select
            aria-label={t("pipelines.remote")}
            disabled={busy}
            value={`${activeRemote.provider}:${activeRemote.name}`}
            onChange={(event) => rememberUnifiedRemote(event.target.value)}
          >
            {unifiedRemotes.map((r) => (
              <option key={`${r.provider}:${r.name}`} value={`${r.provider}:${r.name}`}>
                {r.name} · {r.host} ({r.provider === "github" ? "GitHub" : "GitLab"})
              </option>
            ))}
          </select>
        ) : (
          <span className="pipelines-remote-label">
            {activeRemote.name} · {hostDisplay}
          </span>
        )}
        {allRawRemotes.length > 0 && (
          <button
            type="button"
            className="icon-button pipelines-remote-gear"
            aria-expanded={mappingOpen}
            aria-label={t("pipelines.mapRemoteTitle")}
            title={t("pipelines.mapRemoteTitle")}
            onClick={() => setMappingOpen((open) => !open)}
          >
            <Icon name="settings" size={12} />
          </button>
        )}
      </div>
      {mappingOpen && <div className="pipelines-remote-drawer">{mappingForm}</div>}
    </>
  );
}
