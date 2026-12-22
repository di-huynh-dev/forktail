import { useI18n } from "@/core/i18n/i18n";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { buildFileTree, selectFiles, type ChangedFile, type FileSelection } from "@/core/git/worktree";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useLayoutSection } from "@/core/preferences/LayoutPreferences";
import {
  FolderRows,
  RenamedFrom,
  StageIcon,
  StatusIcon,
  statusLabels,
  type FileGroupName,
} from "@/core/components/files/FileRows";

export type Group = FileGroupName;

export type Selection = FileSelection;

export function FileRow({
  file,
  tree,
  selected,
  onSelect,
  group,
  disabled,
  onAction,
  arriving,
}: {
  file: ChangedFile;
  tree: boolean;
  selected: boolean;
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void;
  group: Group;
  disabled: boolean;
  onAction: (paths: string[] | null, group: Group) => void;
  arriving: boolean;
}) {
  const { t } = useI18n();
  // Only rows added after the list first rendered, such as a file just staged, fade in; the class never changes later.
  const [arrived] = useState(arriving);
  const slash = file.path.lastIndexOf("/");
  const directory = slash < 0 ? "" : file.path.slice(0, slash + 1);
  const name = file.path.slice(slash + 1);
  const status = t(statusLabels[file.status] ?? file.status);
  return (
    <li className={`file-row${selected ? " row-selected" : ""}${arrived ? " file-arrived" : ""}`}>
      <button
        className={`changed-file ${selected ? "file-selected" : ""}`}
        data-file-path={file.path}
        data-file-group={group}
        aria-pressed={selected}
        onClick={onSelect}
        aria-label={`${status}: ${file.path}${file.originalPath ? t("commitDetails.renamedFrom", { path: file.originalPath }) : ""}`}
        title={`${file.originalPath ? `${file.originalPath} → ` : ""}${file.path} · ${status}`}
      >
        <StatusIcon status={file.status} />
        <span className="file-path">
          <RenamedFrom file={file} />
          <span className="file-name">{name}</span>
          {!tree && directory && <span className="file-directory">{directory.slice(0, -1)}</span>}
        </span>
      </button>
      {group !== "conflicts" && (
        <button
          className={`file-stage-action ${group === "staged" ? "unstage-action" : "stage-action"}`}
          disabled={disabled}
          onClick={() => onAction([file.path], group)}
          aria-label={`${group === "staged" ? "Unstage" : "Stage"}: ${file.path}`}
          title={group === "staged" ? t("changes.unstageFile") : t("changes.stageFile")}
        >
          <StageIcon staged={group === "staged"} />
        </button>
      )}
    </li>
  );
}

export function FileGroup({
  group,
  title,
  files,
  tree,
  descending,
  defaultOpen,
  selection,
  onSelect,
  disabled,
  onAction,
}: {
  group: Group;
  title: string;
  files: ChangedFile[];
  tree: boolean;
  descending: boolean;
  defaultOpen: boolean;
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
  disabled: boolean;
  onAction: (paths: string[] | null, group: Group, folder?: string) => void;
}) {
  const { t, locale } = useI18n();
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  const groupId = useId();
  const [open, setOpen] = useLayoutSection(`files:${group}`, defaultOpen);
  useEffect(() => {
    if (selection?.group === group) setOpen(true);
  }, [selection?.group, selection?.path, group]);
  const picked = selection?.group === group ? (selection.paths ?? [selection.path]) : [];
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  const renderFile = (file: ChangedFile) => (
    <FileRow
      key={file.path}
      file={file}
      tree={tree}
      group={group}
      disabled={disabled}
      onAction={onAction}
      arriving={mounted.current}
      selected={picked.includes(file.path)}
      onSelect={(event) => {
        const rows = Array.from(
          event.currentTarget.closest(".file-group")!.querySelectorAll<HTMLButtonElement>(".changed-file"),
        )
          .filter((row) => row.offsetParent !== null)
          .map((row) => row.dataset.filePath!);
        onSelect(
          selectFiles(selection, { group, path: file.path }, rows, event.metaKey || event.ctrlKey, event.shiftKey),
        );
      }}
    />
  );
  return (
    <section className={`file-group file-group-${group} ${open ? "" : "group-collapsed"}`} aria-label={title}>
      <div className="file-group-header">
        <button
          className="file-group-heading"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={`${groupId}-files-${group}`}
        >
          <span className="disclosure" data-open={open}>
            <Icon name="chevron-down" size={12} />
          </span>
          <span className="file-group-title">{title}</span>
          <span className="file-count">{files.length}</span>
        </button>
        {group !== "conflicts" && (
          <button
            className={`group-stage-action ${group === "staged" ? "group-unstage-action" : "group-stage-all-action"}`}
            disabled={disabled || files.length === 0}
            onClick={() => onAction(picked.length > 1 ? picked : null, group)}
            title={picked.length > 1 ? t("changes.applyToSelected") : t("changes.applyToGroup")}
          >
            <StageIcon staged={group === "staged"} />
            <span>
              {picked.length > 1
                ? t(group === "staged" ? "changes.unstageCount" : "changes.stageCount", { count: picked.length })
                : t(group === "staged" ? "changes.unstageAll" : "changes.stageAll")}
            </span>
          </button>
        )}
      </div>
      <div id={`${groupId}-files-${group}`} className="file-group-content" hidden={!open}>
        {files.length ? (
          <ul className="changed-files">
            {tree ? (
              <FolderRows
                node={buildFileTree(files)}
                descending={descending}
                renderFile={renderFile}
                path={`folders:${group}`}
                prefix=""
                group={group}
                disabled={disabled}
                onAction={onAction}
              />
            ) : (
              [...files].sort((a, b) => (descending ? -1 : 1) * collator.compare(a.path, b.path)).map(renderFile)
            )}
          </ul>
        ) : (
          <p className="files-empty">
            {group === "staged" ? (
              <>
                {t("changes.emptyHintPrefix")} <kbd>S</kbd> {t("changes.emptyHintSuffix")}
              </>
            ) : (
              t("changes.noFiles")
            )}
          </p>
        )}
      </div>
    </section>
  );
}
