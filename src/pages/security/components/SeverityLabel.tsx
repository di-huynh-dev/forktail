import { useI18n } from "@/core/i18n/i18n";
import type { Severity } from "../types/security.types";

export function SeverityLabel({ severity }: { severity: Severity }) {
  const { t } = useI18n();
  return (
    <span className="security-severity" data-severity={severity}>
      {t(`security.severity.${severity}`)}
    </span>
  );
}
