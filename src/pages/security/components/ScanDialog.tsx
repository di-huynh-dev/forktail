import { useId } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { NetworkRequest, ScanPreview } from "../types/security.types";
import { CheckDetail } from "./CheckDetail";
import "@/core/components/dialog/RepositoryDialogs.css";

export default function ScanDialog({
  preview,
  onScan,
  onClose,
}: {
  preview: ScanPreview;
  onScan: (online: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const { requests, tools, gaps } = preview;
  const missing = gaps.filter((gap) => gap.tool);
  const describe = (request: NetworkRequest) =>
    request.kind === "packages"
      ? t("security.request.packages", { tool: request.tool, count: request.names })
      : request.kind === "source_rules"
        ? t("security.request.sourceRules", { tool: request.tool })
        : request.text;
  return (
    <dialog
      ref={dialog}
      className="git-dialog security-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="shield-check" size={14} />
        </span>
        <h2 id={`${id}-title`}>{t(tools.length ? "security.consent.title" : "security.noTools.title")}</h2>
      </header>
      {tools.length > 0 ? (
        <>
          <p>{t("security.consent.intro")}</p>
          <ul className="security-requests">
            {requests.map((request) => (
              <li key={`${request.kind}-${"tool" in request ? request.tool : request.text}`}>{describe(request)}</li>
            ))}
          </ul>
          <p className="dialog-note">
            <Icon name="lock" size={14} />
            <span>{t("security.consent.source")}</span>
          </p>
          <p>{t("security.consent.tools", { tools: tools.join(", ") })}</p>
        </>
      ) : (
        <p>{t("security.noTools.text")}</p>
      )}
      {missing.length > 0 && (
        <div>
          <p>{t("security.consent.missing")}</p>
          <ul className="security-requests">
            {missing.map((gap, index) => (
              <li key={index}>
                {t(`security.area.${gap.category}`)}: {gap.detail ? <CheckDetail detail={gap.detail} /> : gap.tool}
              </li>
            ))}
          </ul>
        </div>
      )}
      <footer>
        <button type="button" data-autofocus onClick={onClose}>
          {t(tools.length ? "common.cancel" : "common.close")}
        </button>
        {tools.length > 0 && (
          <>
            <button type="button" onClick={() => onScan(false)}>
              {t("security.consent.offline")}
            </button>
            <button type="button" className="primary" onClick={() => onScan(true)}>
              {t("security.consent.allow")}
            </button>
          </>
        )}
      </footer>
    </dialog>
  );
}
