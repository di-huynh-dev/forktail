import { updateGitHubPreferences } from "../utils/github-preferences";
import { updateGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { saveSelection } from "../utils/pipeline-selection";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { PipelineProvider, UnifiedRemote } from "./PipelineShared";
import type { GitLabError } from "@/core/gitlab/gitlab";

export function RemoteMappingForm({
  mappingRemote,
  mappingTarget,
  repositoryPath,
  setPickedRemote,
  setPageNumber,
  setChosen,
  setError,
  setActionError,
  setMappingOpen,
  retryAt,
  busy,
  setMappingRemote,
  allRawRemotes,
  setMappingTarget,
  allConnections,
  hasCurrentBinding,
  activeRemote,
}: {
  mappingRemote: string;
  mappingTarget: string;
  repositoryPath: string;
  setPickedRemote: Dispatch<SetStateAction<{ provider: PipelineProvider; remote: string } | null>>;
  setPageNumber: Dispatch<SetStateAction<number>>;
  setChosen: Dispatch<SetStateAction<number | null>>;
  setError: Dispatch<SetStateAction<GitLabError | null>>;
  setActionError: Dispatch<SetStateAction<GitLabError | null>>;
  setMappingOpen: Dispatch<SetStateAction<boolean>>;
  retryAt: RefObject<number>;
  busy: boolean;
  setMappingRemote: Dispatch<SetStateAction<string>>;
  allRawRemotes: { name: string; host: string; project: string }[];
  setMappingTarget: Dispatch<SetStateAction<string>>;
  allConnections: { provider: PipelineProvider; instance: string }[];
  hasCurrentBinding: boolean;
  activeRemote: UnifiedRemote | undefined;
}) {
  const { t } = useI18n();
  return (
    <form
      className="pipeline-mapping-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mappingRemote || !mappingTarget) return;
        const [prov, ...instParts] = mappingTarget.split("|");
        const inst = instParts.join("|");
        if (prov !== "github" && prov !== "gitlab") return;
        try {
          if (prov === "github") {
            updateGitHubPreferences((value) => ({
              ...value,
              repositories: {
                ...value.repositories,
                [repositoryPath]: {
                  remote: mappingRemote,
                  bindings: { ...value.repositories[repositoryPath]?.bindings, [mappingRemote]: inst },
                },
              },
            }));
          } else {
            updateGitLabPreferences((value) => ({
              ...value,
              repositories: {
                ...value.repositories,
                [repositoryPath]: {
                  remote: mappingRemote,
                  bindings: { ...value.repositories[repositoryPath]?.bindings, [mappingRemote]: inst },
                },
              },
            }));
          }
          setPickedRemote({ provider: prov, remote: mappingRemote });
          saveSelection(repositoryPath, prov, mappingRemote);
          setPageNumber(1);
          setChosen(null);
          setError(null);
          setActionError(null);
          setMappingOpen(false);
          retryAt.current = 0;
        } catch {
          setError({ code: "storage" });
        }
      }}
    >
      <label>
        {t("pipelines.remote")}
        <select
          aria-label={t("pipelines.chooseRemote")}
          required
          disabled={busy}
          value={mappingRemote}
          onChange={(event) => setMappingRemote(event.target.value)}
        >
          <option value="">{t("pipelines.chooseRemote")}</option>
          {allRawRemotes.map((r) => (
            <option key={r.name} value={r.name}>
              {r.name} · {r.host}/{r.project}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("pipelines.instanceLabel")}
        <select
          aria-label={t("pipelines.instanceLabel")}
          required
          disabled={busy}
          value={mappingTarget}
          onChange={(event) => setMappingTarget(event.target.value)}
        >
          <option value="">{t("pipelines.chooseInstance")}</option>
          {allConnections.map((c) => (
            <option key={`${c.provider}|${c.instance}`} value={`${c.provider}|${c.instance}`}>
              {c.provider === "github" ? "GitHub" : "GitLab"} · {c.instance}
            </option>
          ))}
        </select>
      </label>
      <div className="pipeline-mapping-actions">
        <button type="submit" disabled={busy || !mappingRemote || !mappingTarget}>
          {t("pipelines.mapRemote")}
        </button>
        {hasCurrentBinding && activeRemote && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              try {
                if (activeRemote.provider === "github") {
                  updateGitHubPreferences((value) => {
                    const entry = value.repositories[repositoryPath];
                    if (!entry) return value;
                    const bindings = { ...entry.bindings };
                    delete bindings[activeRemote.name];
                    return {
                      ...value,
                      repositories: { ...value.repositories, [repositoryPath]: { ...entry, bindings } },
                    };
                  });
                } else {
                  updateGitLabPreferences((value) => {
                    const entry = value.repositories[repositoryPath];
                    if (!entry) return value;
                    const bindings = { ...entry.bindings };
                    delete bindings[activeRemote.name];
                    return {
                      ...value,
                      repositories: { ...value.repositories, [repositoryPath]: { ...entry, bindings } },
                    };
                  });
                }
                setMappingOpen(false);
              } catch {
                setError({ code: "storage" });
              }
            }}
          >
            {t("pipelines.removeMapping")}
          </button>
        )}
      </div>
    </form>
  );
}
