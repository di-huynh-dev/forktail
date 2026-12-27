import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import { openLink } from "@/core/links/open-link";
import type { SecurityIssue } from "../types/security.types";
import { advisoryUrl } from "../utils/report";
import { SeverityLabel } from "./SeverityLabel";

export function FindingItem({
  finding,
  busy,
  onDecide,
  onReopen,
}: {
  finding: SecurityIssue;
  busy: boolean;
  onDecide: () => void;
  onReopen: () => void;
}) {
  const { t, locale } = useI18n();
  const url = advisoryUrl(finding.reference);
  const facts: [string, string | null][] = [
    ["security.fact.package", [finding.package, finding.installed].filter(Boolean).join(" ") || null],
    ["security.fact.affected", finding.affected],
    ["security.fact.fixes", finding.fixes.join(", ") || null],
    ["security.fact.broughtInBy", finding.brought_in_by],
    ["security.fact.use", finding.use === "unknown" ? null : t(`security.use.${finding.use}`)],
    ["security.fact.place", finding.place],
    ["security.fact.advisories", finding.advisories.join(", ") || null],
    ["security.fact.rule", finding.rule],
    ["security.fact.tool", [finding.tool, ...finding.also_reported_by].join(", ")],
    ["security.fact.reference", url ? null : finding.reference],
    ["security.fact.reason", finding.reason],
    ["security.fact.expires", finding.expires_at && new Date(finding.expires_at).toLocaleDateString(locale)],
  ];
  const where = finding.package ? [finding.package, finding.installed].filter(Boolean).join(" ") : finding.place;
  return (
    <li>
      <details>
        <summary>
          <Icon name="chevron-right" size={12} />
          <SeverityLabel severity={finding.severity} />
          <span className="security-finding-title">{finding.title}</span>
          {where && <code title={where}>{where}</code>}
          {finding.status !== "open" && (
            <span className="security-muted">{t(`security.status.${finding.status}`)}</span>
          )}
        </summary>
        <dl>
          {facts.map(
            ([key, value]) =>
              value && (
                <div key={key}>
                  <dt>{t(key)}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
        </dl>
        <div className="security-actions">
          {url && (
            <button type="button" onClick={() => openLink({ provider: "github", url, instance: "https://github.com" })}>
              <Icon name="square-arrow-out-up-right" size={12} />
              {t("security.openAdvisory")}
            </button>
          )}
          {finding.is_open ? (
            <button type="button" disabled={busy} onClick={onDecide}>
              {t("security.setAside")}
            </button>
          ) : (
            finding.status !== "ignored_by_tool" && (
              <button type="button" disabled={busy} onClick={onReopen}>
                {t("security.reopen")}
              </button>
            )
          )}
        </div>
      </details>
    </li>
  );
}
