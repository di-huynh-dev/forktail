import { useState } from "react";
import { useI18n } from "@/core/i18n/i18n";
import type { SecurityFinding, SecurityStep } from "../types/security.types";
import { countInStep, stepNotes, stepTitle } from "../utils/report";
import { SeverityLabel } from "./SeverityLabel";

const FIRST = 5;

export function SecuritySteps({
  steps,
  findings = [],
  onPick,
}: {
  steps: SecurityStep[];
  findings?: SecurityFinding[];
  onPick: (findings: string[]) => void;
}) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  if (!steps.length) return null;
  return (
    <section className="security-section" aria-labelledby="security-steps-title">
      <h3 id="security-steps-title">{t("security.steps")}</h3>
      <ol className="security-steps">
        {(all ? steps : steps.slice(0, FIRST)).map((step) => {
          const title = stepTitle(step);
          return (
            <li key={`${step.kind}-${step.findings[0] ?? step.subject}`}>
              <SeverityLabel severity={step.severity} />
              <div>
                <strong>{t(title.key, title.values)}</strong>
                <ul className="security-notes">
                  {stepNotes(step).map((note) => (
                    <li key={note.key}>{t(note.key, note.values)}</li>
                  ))}
                  {step.places.slice(0, 3).map((place) => (
                    <li key={place}>
                      <code>{place}</code>
                    </li>
                  ))}
                </ul>
              </div>
              {step.findings.length > 0 && (
                <button type="button" onClick={() => onPick(step.findings)}>
                  {t("security.stepIssues", { count: countInStep(step, findings) })}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {!all && steps.length > FIRST && (
        <button type="button" className="security-more" onClick={() => setAll(true)}>
          {t("security.showAllSteps", { count: steps.length })}
        </button>
      )}
    </section>
  );
}
