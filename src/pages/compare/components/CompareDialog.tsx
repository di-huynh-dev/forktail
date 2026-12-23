import { useId, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import Skeleton from "@/core/components/feedback/Skeleton";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { SearchSelect } from "@/core/components/select/SearchSelect";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import type { GitRef } from "@/core/types/git.types";
import { useLoaded } from "@/core/utils/use-loaded";
import compareApi from "../services/api";
import type { BranchComparison, CompareMode, CompareStart } from "../types/compare.types";
import { branchChoices, comparisonNote, compareRange, hasMoved, isRemoteRef, shortRef } from "../utils/compare";
import { CompareCommits } from "./CompareCommits";
import { CompareFiles } from "./CompareFiles";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./CompareDialog.css";

export default function CompareDialog({
  path,
  refs,
  start,
  preferences,
  onClose,
}: {
  path: string;
  refs: GitRef[];
  start: CompareStart;
  preferences: EditorPreferences;
  onClose: () => void;
}) {
  const { t, message } = useI18n();
  const titleId = useId();
  const reasonId = useId();
  const dialog = useModalDialog();
  const [pair, setPair] = useState(start);
  const [chosen, setMode] = useState<CompareMode>("introduced");
  const [tab, setTab] = useState<"files" | "commits">("files");
  const [attempt, setAttempt] = useState(0);
  const { base, compare } = pair;
  const names = { base: shortRef(base), compare: shortRef(compare) };
  const ready = !!base && !!compare && base !== compare;
  const loaded = useLoaded(ready ? JSON.stringify([path, base, compare, attempt]) : null, () =>
    compareApi.compare({ path, base, compare }),
  );
  const found = loaded?.value ?? null;
  const mode: CompareMode = found && !found.mergeBase ? "tips" : chosen;
  const note = found && comparisonNote(found);
  const refresh = () => setAttempt((current) => current + 1);
  const choices = branchChoices(refs);
  const options = (value: string) =>
    (value && !choices.includes(value) ? [value, ...choices] : choices).map((ref) => ({
      value: ref,
      label: shortRef(ref),
      description: ref === "HEAD" ? undefined : t(isRemoteRef(ref) ? "branch.remote" : "branch.local"),
    }));
  const field = (side: "base" | "compare") => (
    <div className="compare-field">
      <span aria-hidden="true">{t(`compare.${side}`)}</span>
      <SearchSelect
        label={t(`compare.${side}`)}
        value={pair[side]}
        options={options(pair[side])}
        placeholder={t("compare.find")}
        emptyLabel={t("compare.choose")}
        noResultsLabel={t("compare.noBranches")}
        onChange={(ref) => setPair((current) => ({ ...current, [side]: ref }))}
      />
    </div>
  );
  const facts = ({ mergeBase, baseOnly, compareOnly, ...shown }: BranchComparison) => (
    <ul className="compare-facts">
      <li>
        {names.base} <code title={shown.base}>{shown.base.slice(0, 8)}</code>
      </li>
      <li>
        {names.compare} <code title={shown.compare}>{shown.compare.slice(0, 8)}</code>
      </li>
      {mergeBase && (
        <li>
          {t("compare.mergeBase")} <code title={mergeBase}>{mergeBase.slice(0, 8)}</code>
        </li>
      )}
      <li>{t("compare.onlyIn", { count: compareOnly, name: names.compare })}</li>
      <li>{t("compare.onlyIn", { count: baseOnly, name: names.base })}</li>
    </ul>
  );
  const body = () => {
    if (!ready)
      return <p className="compare-empty">{t(base && base === compare ? "compare.same" : "compare.chooseHint")}</p>;
    if (!loaded) return <Skeleton rows={6} label={t("common.loading")} />;
    if (!found)
      return (
        <div className="compare-failed" role="alert">
          <span>{message(String(loaded.error).replace(/^Error: /, ""))}</span>
          <button type="button" onClick={refresh}>
            {t("common.retry")}
          </button>
        </div>
      );
    if (tab === "commits")
      return (
        <div className="compare-lists">
          <CompareCommits
            title={t("compare.onlyIn", { count: found.compareOnly, name: names.compare })}
            commits={found.compareCommits}
            total={found.compareOnly}
          />
          <CompareCommits
            title={t("compare.onlyIn", { count: found.baseOnly, name: names.base })}
            commits={found.baseCommits}
            total={found.baseOnly}
          />
          {found.compareOnly > 0 && note !== "squashed" && (
            <p className="dialog-note">{t("compare.squashHint", names)}</p>
          )}
        </div>
      );
    const range = compareRange(found, mode);
    return range && <CompareFiles key={`${range.from} ${range.to}`} path={path} preferences={preferences} {...range} />;
  };
  return (
    <dialog
      ref={dialog}
      className="git-dialog compare-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="git-fork" size={14} />
        </span>
        <h2 id={titleId}>{t("compare.title")}</h2>
        <div className="dialog-segments" role="group" aria-label={t("compare.view")}>
          {(["files", "commits"] as const).map((item) => (
            <button key={item} type="button" aria-pressed={item === tab} onClick={() => setTab(item)}>
              {t(`compare.tab.${item}`)}
            </button>
          ))}
        </div>
      </header>
      <div className="compare-branches">
        {field("base")}
        <button
          type="button"
          className="compare-swap"
          title={t("compare.swap")}
          disabled={!base || !compare}
          onClick={() => setPair({ base: compare, compare: base })}
        >
          <Icon name="arrow-left-right" size={14} />
          <span className="sr-only">{t("compare.swap")}</span>
        </button>
        {field("compare")}
      </div>
      <div className="compare-modes">
        <div className="dialog-segments" role="group" aria-label={t("compare.mode")}>
          {(["introduced", "tips"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === mode}
              disabled={item === "introduced" && !!found && !found.mergeBase}
              aria-describedby={reasonId}
              onClick={() => setMode(item)}
            >
              {t(`compare.${item}`)}
            </button>
          ))}
        </div>
        <p id={reasonId}>{ready && t(`compare.explain.${mode}`, names)}</p>
      </div>
      {found && facts(found)}
      {note && (
        <p className="dialog-note" role="status">
          <Icon name="info" size={14} />
          {t(`compare.note.${note}`, { ...names, count: found.compareOnly })}
        </p>
      )}
      {found && hasMoved(found, pair, refs) && (
        <div className="compare-failed" role="status">
          <span>{t("compare.moved")}</span>
          <button type="button" onClick={refresh}>
            {t("common.refresh")}
          </button>
        </div>
      )}
      <div className="compare-body">{body()}</div>
      <footer>
        <button type="button" onClick={onClose}>
          {t("common.close")}
        </button>
      </footer>
    </dialog>
  );
}
