import { DisclosureSummary } from "@/core/components/icon/WorkspaceControls";
import { useEffect, useState } from "react";
import { useI18n } from "@/core/i18n/i18n";
import environmentsApi, { type RemoteBranches } from "../services/api";
import type { EnvironmentRepository } from "../types/environments.types";
import { applyHints, stages, resolveMapping, type ProjectProfile } from "@/core/environments/project-profiles";

export default function ProjectProfileEditor({
  repository,
  profile,
  busy,
  onSave,
  onClose,
}: {
  repository: EnvironmentRepository;
  profile: ProjectProfile | null;
  busy: boolean;
  onSave: (profile: ProjectProfile | null) => void;
  onClose: () => void;
}) {
  const { t, message } = useI18n();
  const [options, setOptions] = useState<RemoteBranches[]>([]);
  const [draft, setDraft] = useState<ProjectProfile>(profile ?? {});
  const [error, setError] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (busy) return;
    let active = true;
    environmentsApi.options(repository.path).then(
      (data) => {
        if (active) {
          setError("");
          setOptions(data);
        }
      },
      (cause) => {
        if (active) setError(String(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [repository.path, busy]);
  const remote = draft.remote ?? options.find((item) => item.name === "origin")?.name ?? options[0]?.name;
  const branches = options.find((item) => item.name === remote)?.branches ?? [];
  const { automatic, duplicate, missing } = resolveMapping(branches, draft);
  const labels = {
    development: t("environments.development"),
    staging: t("environments.staging"),
    production: t("environments.production"),
  };
  const invalid = !!error || !branches.length || duplicate || missing || busy || detecting;
  async function detect() {
    setDetecting(true);
    try {
      const hints = await environmentsApi.hints(repository.path, { ...draft, remote });
      setDraft((current) => applyHints(current, hints));
      setNotice(t("environments.reviewHints"));
    } catch (cause) {
      setNotice(message(String(cause)));
    } finally {
      setDetecting(false);
    }
  }
  return (
    <form
      className="project-profile"
      aria-label={t("environments.editProfile", { name: repository.name })}
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid) onSave({ ...draft, remote });
      }}
    >
      {error ? (
        <span role="alert">{message(error)}</span>
      ) : !options.length ? (
        <span role="status">{t("common.loading")}</span>
      ) : (
        <>
          <fieldset className="profile-fields" disabled={busy || detecting}>
            <label>
              {t("environments.remote")}
              <select
                value={remote}
                disabled={busy}
                onChange={(e) => {
                  setNotice("");
                  setDraft({ remote: e.target.value });
                }}
              >
                {!options.some((item) => item.name === remote) && (
                  <option disabled value={remote}>
                    {remote} — {t("environments.unavailable")}
                  </option>
                )}
                {options.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            {stages.map((field) => {
              const value = draft[field];
              return (
                <label key={field}>
                  {labels[field]}
                  <select
                    value={value ?? ""}
                    disabled={busy || !branches.length}
                    onChange={(event) => {
                      setNotice("");
                      setDraft({
                        ...draft,
                        [field]: event.target.value || undefined,
                        [`${field}Key`]: undefined,
                        [`${field}Deploy`]: undefined,
                        ...(field === "staging" || field === "development" ? { stagingMode: undefined } : {}),
                      });
                    }}
                  >
                    <option value="">
                      {t("environments.auto")} · {automatic[field] ?? "–"}
                    </option>
                    {value && !branches.includes(value) && (
                      <option disabled value={value}>
                        {value} — {t("environments.unavailable")}
                      </option>
                    )}
                    {branches.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </fieldset>
          <details className="profile-details">
            <DisclosureSummary>{t("environments.releaseSettings")}</DisclosureSummary>
            <fieldset className="profile-fields" disabled={busy || detecting}>
              <label>
                {t("environments.stagingMode")}
                <select
                  value={draft.stagingMode ?? ""}
                  onChange={(e) => setDraft({ ...draft, stagingMode: e.target.value || undefined })}
                >
                  <option value="">—</option>
                  <option value="merge">{t("environments.merge")}</option>
                  <option value="pick">{t("environments.pick")}</option>
                </select>
              </label>
              {stages.map((stage) => {
                const key = `${stage}Key` as const;
                const deploy = `${stage}Deploy` as const;
                return (
                  <div key={stage}>
                    <label>
                      {labels[stage]} · {t("environments.versionKey")}
                      <input
                        placeholder="APP_VERSION"
                        pattern="[A-Za-z_][A-Za-z0-9_]*"
                        value={draft[key] ?? ""}
                        onChange={(e) => setDraft({ ...draft, [key]: e.target.value || undefined })}
                      />
                    </label>
                    <label>
                      {labels[stage]} · {t("environments.deploy")}
                      <select
                        value={draft[deploy] ?? ""}
                        onChange={(e) => setDraft({ ...draft, [deploy]: e.target.value || undefined })}
                      >
                        <option value="">—</option>
                        <option value="branch">{t("environments.byBranch")}</option>
                        <option value="tag">Tag</option>
                        <option value="manual">{t("environments.manual")}</option>
                      </select>
                    </label>
                  </div>
                );
              })}
            </fieldset>
            <button type="button" disabled={invalid} onClick={() => void detect()}>
              {detecting ? t("common.loading") : t("environments.detect")}
            </button>
            <span role="status">{notice || t("environments.hintHelp")}</span>
          </details>
          <span className={invalid && !busy ? "profile-warning" : ""} role="status">
            {!branches.length || missing
              ? t("environments.profileMissing")
              : duplicate
                ? t("environments.error.duplicateBranch")
                : t("environments.localProfile")}
          </span>
        </>
      )}
      <div className="profile-actions">
        <button type="button" disabled={!profile || busy} onClick={() => onSave(null)}>
          {t("common.reset")}
        </button>
        <button type="button" onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button type="submit" className="primary" disabled={invalid}>
          {t("common.save")}
        </button>
      </div>
    </form>
  );
}
