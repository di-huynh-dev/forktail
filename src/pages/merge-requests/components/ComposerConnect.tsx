import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { GitLabRemote } from "@/core/gitlab/gitlab";
import { useI18n } from "@/core/i18n/i18n";

export default function ComposerConnect({
  remotes,
  remote,
  onSettings,
}: {
  remotes: GitLabRemote[];
  remote: GitLabRemote | undefined;
  onSettings: () => void;
}) {
  const { t } = useI18n();
  const hosts = [...new Set((remote ? [remote] : remotes).map(({ host }) => host))];
  const connected = !remote && remotes.some(({ instance }) => instance);
  return (
    <div className="merge-request-empty">
      <Icon name="git-pull-request" size={24} />
      {!remotes.length ? (
        <p>{t("mergeRequests.compose.noRemote")}</p>
      ) : connected ? (
        <p>{t("mergeRequests.compose.chooseRemoteHint")}</p>
      ) : (
        <>
          <p>{t("mergeRequests.compose.connectHint", { host: hosts.join(", ") })}</p>
          <button type="button" onClick={onSettings}>
            {t("mergeRequests.compose.connect")}
          </button>
        </>
      )}
    </div>
  );
}
