import { useMemo, useState } from "react";
import { DiffTable } from "@/core/components/diff/DiffTable";
import Skeleton from "@/core/components/feedback/Skeleton";
import { DiffModeSwitch, FileBrowser } from "@/core/components/files/FileBrowser";
import { parsePatch } from "@/core/diff/diff";
import { highlightDiff } from "@/core/diff/syntax";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import { useLoaded } from "@/core/utils/use-loaded";
import compareApi from "../services/api";

const noHighlight = { old: new Map<number, string>(), new: new Map<number, string>() };

export function CompareFiles({
  path,
  from,
  to,
  preferences,
}: {
  path: string;
  from: string;
  to: string;
  preferences: EditorPreferences;
}) {
  const { t, message } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<"inline" | "split">("inline");
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const files = useLoaded(JSON.stringify([path, from, to, attempt]), () => compareApi.files({ path, from, to }));
  const file = files?.value?.find((item) => item.path === selected) ?? files?.value?.[0] ?? null;
  const args = { path, from, to, filePath: file?.path ?? "", ignoreWhitespace };
  const diff = useLoaded(file && JSON.stringify([args, attempt]), () => compareApi.diff(args));
  const hunks = useMemo(() => parsePatch(diff?.value?.patch ?? ""), [diff?.value]);
  const syntax = useMemo(
    () => (preferences.syntaxHighlighting && file ? highlightDiff(hunks, file.path, file.originalPath) : noHighlight),
    [hunks, file, preferences.syntaxHighlighting],
  );
  const failed = (error: unknown) => (
    <div className="compare-failed" role="alert">
      <span>{message(String(error).replace(/^Error: /, ""))}</span>
      <button type="button" onClick={() => setAttempt((current) => current + 1)}>
        {t("common.retry")}
      </button>
    </div>
  );
  if (!files) return <Skeleton rows={6} label={t("mergeRequests.readingChanges")} />;
  if (files.error) return failed(files.error);
  if (!files.value || !file) return <p className="compare-empty">{t("compare.noFiles")}</p>;
  const note = () => {
    const value = diff?.value;
    if (!value) return null;
    if (value.binary) return t("diff.binaryFile");
    if (value.truncated) return t("diff.tooLarge");
    if (hunks.length) return null;
    if (value.message) return message(value.message);
    return t(value.status === "renamed" ? "diff.renamedWithoutChanges" : "diff.noTextDifferences");
  };
  const text = note();
  return (
    <FileBrowser
      files={files.value}
      file={file}
      onSelect={setSelected}
      bar={
        <>
          <label>
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(event) => setIgnoreWhitespace(event.target.checked)}
            />
            <span>{t("diff.ignoreWhitespace")}</span>
          </label>
          <DiffModeSwitch mode={mode} onChange={setMode} />
        </>
      }
    >
      <div className="file-browser-scroll" key={file.path}>
        {!diff && <Skeleton rows={8} label={t("common.loading")} />}
        {!!diff?.error && failed(diff.error)}
        {text && <p className="diff-message">{text}</p>}
        {!text && hunks.length > 0 && (
          <DiffTable
            hunks={hunks}
            syntax={syntax}
            mode={mode}
            wordWrap={preferences.wordWrap}
            tabWidth={preferences.tabWidth}
          />
        )}
      </div>
    </FileBrowser>
  );
}
