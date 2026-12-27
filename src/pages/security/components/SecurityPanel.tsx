import { useEffect, useRef, useState } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { useSecurity } from "../hooks/use-security";
import type { SecurityFinding } from "../types/security.types";
import { noFilter, type IssueFilter } from "../utils/report";
import DecisionDialog from "./DecisionDialog";
import ScanDialog from "./ScanDialog";
import { SecurityCoverage } from "./SecurityCoverage";
import { SecurityFindings } from "./SecurityFindings";
import { SecuritySteps } from "./SecuritySteps";
import { SecuritySummary } from "./SecuritySummary";
import "./Security.css";

export default function SecurityPanel({
  repositoryPath,
  repositoryName,
  visible,
  onScanningChange,
  onClose,
}: {
  repositoryPath: string;
  repositoryName: string;
  visible: boolean;
  onScanningChange: (scanning: boolean) => void;
  onClose: () => void;
}) {
  const { t, message, locale } = useI18n();
  const security = useSecurity({ path: repositoryPath, visible, onScanningChange });
  const { report, loading, error, preparing, preview, progress, stopping } = security;
  const [filter, setFilter] = useState<IssueFilter>(noFilter);
  const [deciding, setDeciding] = useState<SecurityFinding | null>(null);
  const [reopening, setReopening] = useState(false);
  const issues = useRef<HTMLHeadingElement>(null);
  const checked = report?.checked_at ? report : null;

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, onClose]);

  function showIssues(values: Partial<IssueFilter>) {
    setFilter({ ...noFilter, ...values });
    issues.current?.scrollIntoView({ block: "start" });
    issues.current?.focus({ preventScroll: true });
  }

  async function reopen(finding: SecurityFinding) {
    setReopening(true);
    security.setError(await security.decide({ finding: finding.id, decision: "open", reason: "", days: null }));
    setReopening(false);
  }

  return (
    <section className="security-view" hidden={!visible} aria-label={t("security.title")}>
      <header className="security-bar">
        <button type="button" className="security-back" onClick={onClose}>
          <Icon name="arrow-left" size={14} />
          <span>{t("common.back")}</span>
          <kbd>Esc</kbd>
        </button>
        <h2>
          <Icon name="shield-check" size={15} />
          <span>{t("security.title")}</span>
        </h2>
        <span className="security-repository">{repositoryName}</span>
        {progress ? (
          <button type="button" disabled={stopping} onClick={security.stop}>
            <Icon name="square" size={12} />
            {t(stopping ? "security.stopping" : "security.stop")}
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={preparing || loading}
            onClick={() => void security.prepare()}
          >
            <Icon name="play" size={12} />
            {t(preparing ? "security.preparing" : checked ? "security.scanAgain" : "security.scan")}
          </button>
        )}
      </header>
      <div className="security-scroll">
        <div className="security-container">
          {error && (
            <p className="security-error" role="alert">
              <Icon name="triangle-alert" size={14} />
              <span>{message(error)}</span>
              <button type="button" onClick={() => void security.load()}>
                {t("common.retry")}
              </button>
            </p>
          )}
          {progress && (
            <div className="security-progress" role="status">
              <strong>{t("security.scanning")}</strong>
              <ul>
                {progress.map(({ tool, done }, index) => (
                  <li key={index}>
                    <Icon name={done ? "check" : "refresh-cw"} size={12} />
                    {t(done ? "security.toolDone" : "security.toolRunning", { tool })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {loading && <p role="status">{t("common.loading")}</p>}
          {!loading && !checked && !progress && !error && (
            <div className="security-empty">
              <h3>{t("security.never")}</h3>
              <p>{t("security.neverText")}</p>
            </div>
          )}
          {checked && (
            <>
              <p className="security-muted">
                {t("security.checkedAt", {
                  time: formatRelativeTime(new Date(checked.checked_at!).getTime(), locale),
                })}
                {checked.revision && ` ${t("security.atCommit", { revision: checked.revision.slice(0, 7) })}`}
                {checked.has_uncommitted_changes && ` ${t("security.withChanges")}`}
              </p>
              <SecuritySummary report={checked} onPick={(category, severity) => showIssues({ category, severity })} />
              <SecuritySteps
                steps={checked.steps}
                findings={checked.findings}
                onPick={(step) => showIssues({ step })}
              />
              <SecurityFindings
                report={checked}
                filter={filter}
                setFilter={setFilter}
                heading={issues}
                busy={!!progress || reopening}
                onDecide={setDeciding}
                onReopen={(finding) => void reopen(finding)}
              />
              <SecurityCoverage rows={checked.coverage} />
            </>
          )}
        </div>
      </div>
      {visible && preview && (
        <ScanDialog preview={preview} onScan={(online) => void security.scan(online)} onClose={security.closePreview} />
      )}
      {visible && deciding && (
        <DecisionDialog finding={deciding} onDecide={security.decide} onClose={() => setDeciding(null)} />
      )}
    </section>
  );
}
