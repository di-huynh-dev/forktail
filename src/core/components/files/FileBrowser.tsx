import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { StatusIcon, statusLabels } from "./FileRows";
import "./FileBrowser.css";

const pageSize = 200;
type BrowsedFile = { path: string; originalPath: string | null; status: string };

export function FileBrowser<File extends BrowsedFile>({
  files,
  file,
  bar,
  summary,
  extra,
  children,
  onSelect,
}: {
  files: File[];
  file: File;
  bar: ReactNode;
  summary?: ReactNode;
  extra?: (file: File) => ReactNode;
  children: ReactNode;
  onSelect: (path: string) => void;
}) {
  const { t } = useI18n();
  const [limit, setLimit] = useState(pageSize);
  const shown = Math.max(limit, files.findIndex(({ path }) => path === file.path) + 1);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [file.path]);
  return (
    <div className="file-browser">
      <nav aria-label={t("mergeRequests.files")}>
        {summary}
        <ul ref={list}>
          {files.slice(0, shown).map((item) => {
            const { path, originalPath, status } = item;
            const slash = path.lastIndexOf("/") + 1;
            return (
              <li key={path}>
                <button
                  type="button"
                  aria-current={path === file.path ? "true" : undefined}
                  title={[t(statusLabels[status] ?? "fileStatus.modified"), originalPath, path]
                    .filter(Boolean)
                    .join(" · ")}
                  onClick={() => onSelect(path)}
                >
                  <StatusIcon status={status} />
                  <span className="file-browser-name">
                    <span>{path.slice(slash)}</span>
                    <small>{path.slice(0, slash)}</small>
                  </span>
                  {extra?.(item)}
                </button>
              </li>
            );
          })}
        </ul>
        {files.length > shown && (
          <button type="button" className="file-browser-more" onClick={() => setLimit(shown + pageSize)}>
            {t("mergeRequests.compose.showMore", { shown, count: files.length })}
          </button>
        )}
      </nav>
      <section aria-label={file.path}>
        <div className="file-browser-bar">
          <strong title={file.path}>{file.path}</strong>
          {bar}
        </div>
        {children}
      </section>
    </div>
  );
}

export function DiffModeSwitch({
  mode,
  onChange,
}: {
  mode: "inline" | "split";
  onChange: (mode: "inline" | "split") => void;
}) {
  const { t } = useI18n();
  return (
    <div className="dialog-segments" role="group" aria-label={t("mergeRequests.layout")}>
      {(["inline", "split"] as const).map((item) => (
        <button key={item} type="button" aria-pressed={item === mode} onClick={() => onChange(item)}>
          {t(item === "split" ? "diff.split" : "diff.unified")}
        </button>
      ))}
    </div>
  );
}
