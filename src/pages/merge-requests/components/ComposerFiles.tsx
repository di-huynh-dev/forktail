import { useMemo, useState } from "react";
import { DiffModeSwitch, FileBrowser } from "@/core/components/files/FileBrowser";
import { DiffTable } from "@/core/components/diff/DiffTable";
import { parsePatch } from "@/core/diff/diff";
import { highlightDiff } from "@/core/diff/syntax";
import { useI18n } from "@/core/i18n/i18n";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import type { Comparison } from "../types/compose.types";

const noHighlight = { old: new Map<number, string>(), new: new Map<number, string>() };

export default function ComposerFiles({
  comparison,
  preferences,
  onCompare,
}: {
  comparison: Comparison;
  preferences: EditorPreferences;
  onCompare: () => void;
}) {
  const { t } = useI18n();
  const { files, partial } = comparison;
  const [path, setPath] = useState<string | null>(null);
  const [mode, setMode] = useState<"inline" | "split">("inline");
  const file = files.find((item) => item.path === path) ?? files[0] ?? null;
  const hunks = useMemo(() => parsePatch(file?.patch ?? ""), [file]);
  const syntax = useMemo(
    () => (preferences.syntaxHighlighting && file ? highlightDiff(hunks, file.path, file.originalPath) : noHighlight),
    [hunks, file, preferences.syntaxHighlighting],
  );
  const openInGitLab = (
    <button type="button" onClick={onCompare}>
      {t("pipelines.openInGitlab")}
    </button>
  );
  if (!file)
    return (
      <div className="merge-request-empty">
        <p>{t(partial ? "mergeRequests.compose.partial" : "mergeRequests.noFiles")}</p>
        {partial && openInGitLab}
      </div>
    );
  const note = file.binary
    ? "diff.binaryFile"
    : file.limited
      ? "mergeRequests.compose.fileLimited"
      : hunks.length
        ? null
        : file.status === "renamed"
          ? "diff.renamedWithoutChanges"
          : "diff.noTextDifferences";
  return (
    <div className="composer-files">
      {partial && (
        <div className="merge-request-failed" role="status">
          <span>
            <strong>{t("mergeRequests.compose.partialTitle")}</strong> {t("mergeRequests.compose.partial")}
          </span>
          {openInGitLab}
        </div>
      )}
      <FileBrowser
        files={files}
        file={file}
        onSelect={setPath}
        extra={({ added, removed }) =>
          added !== null &&
          removed !== null && (
            <small className="composer-lines">
              +{added} −{removed}
            </small>
          )
        }
        bar={<DiffModeSwitch mode={mode} onChange={setMode} />}
      >
        <div className="file-browser-scroll" key={file.path}>
          {note ? (
            <div className="diff-message">
              <p>{t(note)}</p>
              {file.limited && openInGitLab}
            </div>
          ) : (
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
    </div>
  );
}
