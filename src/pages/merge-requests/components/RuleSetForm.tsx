import { useState } from "react";
import { useI18n } from "@/core/i18n/i18n";
import reviewApi from "../services/review.api";
import type { RuleGroup, RuleScope, RuleSet } from "../types/review.types";

export type RuleProject = { key: string; name: string };

const scopeValue = (scope: RuleScope) =>
  scope.kind === "all" ? "all" : scope.kind === "group" ? `group:${scope.group}` : `project:${scope.project}`;

function scopeOf(value: string): RuleScope {
  if (value.startsWith("group:")) return { kind: "group", group: value.slice(6) };
  if (value.startsWith("project:")) return { kind: "project", project: value.slice(8) };
  return { kind: "all" };
}

export default function RuleSetForm({
  start,
  isNew,
  groups,
  projects,
  describeScope,
  onSave,
  onCancel,
}: {
  start: RuleSet;
  isNew: boolean;
  groups: RuleGroup[];
  projects: RuleProject[];
  describeScope: (scope: RuleScope) => string;
  onSave: (set: RuleSet) => void;
  onCancel: () => void;
}) {
  const { t, language, message } = useI18n();
  const [draft, setDraft] = useState(start);
  const [error, setError] = useState("");
  const { name, source, scope, files } = draft;
  const complete = !!name.trim() && !!(source.kind === "file" ? source.path : source.text.trim());
  const scopes: RuleScope[] = [
    { kind: "all" },
    ...groups.map(({ id }): RuleScope => ({ kind: "group", group: id })),
    ...projects.map(({ key }): RuleScope => ({ kind: "project", project: key })),
  ];
  if (!scopes.some((item) => scopeValue(item) === scopeValue(scope))) scopes.push(scope);
  async function chooseFile() {
    setError("");
    try {
      const path = await reviewApi.chooseRuleFile({ language });
      if (!path) return;
      const file = path.split(/[\\/]/).pop() ?? path;
      setDraft((current) => ({ ...current, name: current.name || file, source: { kind: "file", path } }));
    } catch (cause) {
      setError(String(cause));
    }
  }
  return (
    <form
      className="review-rule-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (complete) onSave({ ...draft, name: name.trim(), files: files.trim() });
      }}
    >
      <h4>{t(isNew ? "settings.review.add" : "settings.review.edit")}</h4>
      <div className="dialog-segments" role="group" aria-label={t("settings.review.source")}>
        {(["file", "text"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={source.kind === kind}
            onClick={() =>
              source.kind !== kind &&
              setDraft({ ...draft, source: kind === "file" ? { kind, path: "" } : { kind, text: "" } })
            }
          >
            {t(`settings.review.source.${kind}`)}
          </button>
        ))}
      </div>
      {source.kind === "file" ? (
        <div className="review-rule-file">
          <code>{source.path || t("settings.review.fileNone")}</code>
          <button type="button" autoFocus onClick={() => void chooseFile()}>
            {t("settings.review.fileChoose")}
          </button>
          <p>{t("settings.review.fileHint")}</p>
        </div>
      ) : (
        <label>
          {t("settings.review.text")}
          <textarea
            autoFocus
            rows={6}
            value={source.text}
            onChange={(event) => setDraft({ ...draft, source: { kind: "text", text: event.target.value } })}
          />
        </label>
      )}
      <label>
        {t("common.name")}
        <input value={name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
      </label>
      <label>
        {t("settings.review.scope")}
        <select
          className="settings-select"
          value={scopeValue(scope)}
          onChange={(event) => setDraft({ ...draft, scope: scopeOf(event.target.value) })}
        >
          {scopes.map((item) => (
            <option key={scopeValue(item)} value={scopeValue(item)}>
              {describeScope(item)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("settings.review.files")}
        <input
          value={files}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setDraft({ ...draft, files: event.target.value })}
        />
        <small>{t("settings.review.filesHint")}</small>
      </label>
      {error && (
        <p className="review-settings-error" role="alert">
          {message(error)}
        </p>
      )}
      <div className="review-rule-actions">
        <button
          type="submit"
          className="primary"
          aria-disabled={!complete}
          title={complete ? undefined : t("common.fillRequired")}
        >
          {t("settings.review.save")}
        </button>
        <button type="button" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
