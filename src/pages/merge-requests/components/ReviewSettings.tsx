import { useRef, useState } from "react";
import ConfirmDialog from "@/core/components/feedback/ConfirmDialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { AiRequest } from "@/core/preferences/git-preferences";
import type { RuleGroup, RuleScope, RuleSet } from "../types/review.types";
import ReviewAiSettings from "./ReviewAiSettings";
import RuleSetForm, { type RuleProject } from "./RuleSetForm";
import "./ReviewSettings.css";

export type { RuleProject };

export default function ReviewSettings({
  sets,
  onSets,
  ai,
  onAi,
  groups,
  projects,
  saved,
}: {
  sets: RuleSet[];
  onSets: (sets: RuleSet[]) => void;
  ai: AiRequest | null;
  onAi: (ai: AiRequest) => void;
  groups: RuleGroup[];
  projects: RuleProject[];
  saved: { count: number; size: number; clear: () => void };
}) {
  const { t, locale } = useI18n();
  const [clearing, setClearing] = useState(false);
  const [draft, setDraft] = useState<RuleSet | null>(null);
  const describeScope = (scope: RuleScope) => {
    if (scope.kind === "all") return t("settings.review.scope.all");
    if (scope.kind === "group") {
      const group = groups.find(({ id }) => id === scope.group);
      return group ? t("settings.review.scope.group", { name: group.name }) : t("settings.review.scope.gone");
    }
    const known = projects.find(({ key }) => key === scope.project);
    return t("settings.review.scope.project", { name: known?.name ?? scope.project.split("|").pop()! });
  };
  const add = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const edit = (set: RuleSet, from: HTMLButtonElement) => {
    opener.current = from;
    setDraft(set);
  };
  const close = () => {
    opener.current?.focus();
    setDraft(null);
  };
  const isNew = !!draft && !sets.some(({ id }) => id === draft.id);
  return (
    <section className="review-settings" aria-labelledby="review-settings-title">
      <h3 id="review-settings-title">{t("settings.review.label")}</h3>
      <ReviewAiSettings ai={ai} onAi={onAi} />
      <div className="review-settings-heading">
        <h4>{t("settings.review.sets")}</h4>
        <button
          ref={add}
          type="button"
          onClick={(event) =>
            edit(
              {
                id: crypto.randomUUID(),
                name: "",
                source: { kind: "file", path: "" },
                scope: { kind: "all" },
                files: "",
              },
              event.currentTarget,
            )
          }
        >
          <Icon name="plus" size={14} />
          {t("settings.review.add")}
        </button>
      </div>
      <p>{t(sets.length ? "settings.review.setsHint" : "settings.review.empty")}</p>
      {sets.length > 0 && (
        <ul className="review-rule-sets">
          {sets.map((set) => (
            <li key={set.id}>
              <div>
                <strong>{set.name}</strong>{" "}
                <code>
                  {set.source.kind === "file"
                    ? set.source.path
                    : t("settings.review.typed", {
                        count: set.source.text.split("\n").filter((line) => line.trim()).length,
                      })}
                </code>{" "}
                <span>
                  {describeScope(set.scope)}
                  {set.files && ` (${set.files})`}
                </span>
              </div>
              <button
                type="button"
                aria-label={t("settings.review.editNamed", { name: set.name })}
                onClick={(event) => edit(set, event.currentTarget)}
              >
                {t("common.edit")}
              </button>
              <button
                type="button"
                aria-label={t("settings.review.removeNamed", { name: set.name })}
                onClick={() => {
                  add.current?.focus();
                  onSets(sets.filter(({ id }) => id !== set.id));
                  if (draft?.id === set.id) setDraft(null);
                }}
              >
                {t("common.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <RuleSetForm
          key={draft.id}
          start={draft}
          isNew={isNew}
          groups={groups}
          projects={projects}
          describeScope={describeScope}
          onSave={(saved) => {
            onSets(isNew ? [...sets, saved] : sets.map((set) => (set.id === saved.id ? saved : set)));
            close();
          }}
          onCancel={close}
        />
      )}
      <div className="review-settings-heading">
        <h4>{t("settings.review.saved")}</h4>
        {saved.count > 0 && (
          <button type="button" onClick={() => setClearing(true)}>
            {t("settings.review.savedDelete")}
          </button>
        )}
      </div>
      <p>
        {saved.count
          ? t("settings.review.savedHint", {
              count: saved.count,
              size: Math.ceil(saved.size / 1024).toLocaleString(locale),
            })
          : t("settings.review.savedNone")}
      </p>
      {clearing && (
        <ConfirmDialog
          title={t("settings.review.savedTitle")}
          description={t("settings.review.savedDescription")}
          confirm={t("common.delete")}
          busy={false}
          onConfirm={() => {
            saved.clear();
            setClearing(false);
          }}
          onClose={() => setClearing(false)}
        />
      )}
    </section>
  );
}
