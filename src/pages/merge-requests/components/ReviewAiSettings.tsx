import { SearchSelect } from "@/core/components/select/SearchSelect";
import { useI18n } from "@/core/i18n/i18n";
import { aiProviders, type AiProvider, type AiRequest } from "@/core/preferences/git-preferences";
import { useLoaded } from "@/core/utils/use-loaded";
import reviewApi from "../services/review.api";
import { reviewProviders, startingAi } from "../utils/review-ai";

export default function ReviewAiSettings({ ai, onAi }: { ai: AiRequest | null; onAi: (ai: AiRequest) => void }) {
  const { t, message } = useI18n();
  const provider = ai?.provider ?? null;
  const loaded = useLoaded(provider, () => reviewApi.models({ provider: provider! }));
  const models = loaded?.value ?? [];
  const selected = models.find(({ slug }) => slug === ai?.model);
  const byDefault = t("settings.git.aiDefault", {
    provider: aiProviders.find(({ id }) => id === provider)?.name ?? "",
  });
  const offered = selected ? selected.reasoning : [...new Set(models.flatMap(({ reasoning }) => reasoning))];
  const reasoning = ai?.reasoning && !offered.includes(ai.reasoning) ? [ai.reasoning, ...offered] : offered;
  return (
    <div className="review-ai-settings">
      <label>
        {t("settings.review.ai")}
        <select
          className="settings-select"
          value={provider ?? "codex"}
          onChange={(event) => onAi(startingAi(event.target.value as AiProvider))}
        >
          {aiProviders.map(({ id, name }) => (
            <option key={id} value={id} disabled={!reviewProviders.includes(id)}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {ai && (
        <div className="review-ai-model">
          {t("settings.git.aiModel")}
          <SearchSelect
            label={t("settings.git.aiModel")}
            value={ai.model}
            placeholder={t("settings.git.aiModelSearch")}
            emptyLabel={byDefault}
            noResultsLabel={t("settings.git.aiModelNoResults")}
            disabled={!models.length}
            options={[
              { value: "", label: byDefault },
              ...models.map(({ slug, name }) => ({ value: slug, label: name, description: slug })),
              ...(ai.model && !selected ? [{ value: ai.model, label: ai.model }] : []),
            ]}
            onChange={(model) => onAi({ ...ai, model })}
          />
        </div>
      )}
      {ai?.provider === "claude" && (
        <label>
          {t("settings.git.aiReasoning")}
          <select
            className="settings-select"
            value={ai.reasoning}
            onChange={(event) => onAi({ ...ai, reasoning: event.target.value })}
          >
            <option value="">{byDefault}</option>
            {reasoning.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>{t(ai ? "settings.review.aiHint" : "settings.review.codex")}</p>
      {ai && <p>{t("settings.review.codex")}</p>}
      {loaded?.error != null && (
        <p className="review-settings-error" role="alert">
          {t("settings.git.aiModelsUnavailable", { error: message(String(loaded.error)) })}
        </p>
      )}
    </div>
  );
}
