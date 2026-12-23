import { useId, useState, useSyncExternalStore } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import { links, openLink } from "@/core/links/open-link";
import type { LinkProblem as Problem } from "@/core/links/opener";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./LinkProblem.css";

const hostOf = (instance: string | null) => (instance && URL.canParse(instance) ? new URL(instance).host : "");

export function LinkProblemDialog({
  problem: { kind, link, url, project },
  onSettings,
  onClose,
}: {
  problem: Problem;
  onSettings: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const [copied, setCopied] = useState<"links.copied" | "links.copyFailed" | null>(null);
  const settings = link.provider === "gitlab" && kind !== "browser" && kind !== "missing";
  const leave = (run: () => void) => () => {
    onClose();
    run();
  };
  return (
    <dialog
      ref={dialog}
      className="git-dialog link-problem"
      aria-labelledby={id}
      aria-describedby={`${id}-reason`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="square-arrow-out-up-right" size={14} />
        </span>
        <h2 id={id}>{t("links.title")}</h2>
      </header>
      <p id={`${id}-reason`}>
        {t(`links.problem.${link.provider === "web" && kind === "project" ? "remote" : kind}`, {
          host: hostOf(link.instance),
        })}
      </p>
      {url && <code className="link-problem-url">{url}</code>}
      <p className="link-problem-status" role="status">
        {copied && t(copied)}
      </p>
      <footer>
        <button type="button" onClick={onClose}>
          {t("common.close")}
        </button>
        {settings && (
          <button type="button" onClick={leave(onSettings)}>
            {t(kind === "instance" ? "links.connect" : "links.settings")}
          </button>
        )}
        {link.fix && kind !== "browser" && (
          <button type="button" onClick={leave(link.fix.run)}>
            {link.fix.label}
          </button>
        )}
        {project && kind !== "browser" && (
          <button
            type="button"
            className="primary"
            data-autofocus
            onClick={leave(() => openLink({ provider: link.provider, instance: link.instance, url: project, project }))}
          >
            {t("links.openProject")}
          </button>
        )}
        {url && (
          <>
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(url).then(
                  () => setCopied("links.copied"),
                  () => setCopied("links.copyFailed"),
                )
              }
            >
              <Icon name="copy" size={14} />
              {t("links.copy")}
            </button>
            <button type="button" className="primary" data-autofocus onClick={leave(() => openLink(link))}>
              {t("common.retry")}
            </button>
          </>
        )}
      </footer>
    </dialog>
  );
}

export default function LinkProblem({ onSettings }: { onSettings: () => void }) {
  const problem = useSyncExternalStore(links.subscribe, links.current, links.current);
  return problem && <LinkProblemDialog problem={problem} onSettings={onSettings} onClose={links.dismiss} />;
}
