import { useI18n } from "@/core/i18n/i18n";
import { LayoutDetails } from "@/core/preferences/LayoutPreferences";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { folderFiles, type ChangedFile, type FileTree } from "@/core/git/worktree";

export type FileGroupName = "staged" | "unstaged" | "conflicts";
export const statusLabels: Record<string, string> = {
  added: "fileStatus.added",
  modified: "fileStatus.modified",
  deleted: "fileStatus.deleted",
  renamed: "fileStatus.renamed",
  copied: "fileStatus.copied",
  untracked: "fileStatus.untracked",
  typechanged: "fileStatus.typeChanged",
  conflicted: "changes.group.conflicts",
};

// Shows the old name before the new one ("old → new"); a file moved without renaming shows its old folder instead.
export function RenamedFrom({ file }: { file: ChangedFile }) {
  if (!file.originalPath) return null;
  const oldName = file.originalPath.slice(file.originalPath.lastIndexOf("/") + 1);
  const newName = file.path.slice(file.path.lastIndexOf("/") + 1);
  const from =
    oldName === newName ? file.originalPath.slice(0, file.originalPath.lastIndexOf("/") + 1) || "/" : oldName;
  return (
    <span className="file-renamed-from" aria-hidden="true">
      {from}
      <span className="file-renamed-arrow">→</span>
    </span>
  );
}

export function StatusIcon({ status }: { status: string }) {
  const paths: Record<string, string> = {
    added: "M8 3v10M3 8h10",
    untracked: "M8 3v10M3 8h10",
    modified: "M3 10l7-7 3 3-7 7-4 1 1-4zM8 5l3 3",
    deleted: "M3 8h10",
    renamed: "M2 8h11M9 4l4 4-4 4",
    copied: "M6 6h7v7H6zM3 10H2V2h8v1",
    typechanged: "M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3",
    conflicted: "M8 2l7 12H1L8 2zM8 6v4M8 12v.1",
  };
  return (
    <svg
      className={`file-status status-${status}`}
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[status] ?? paths.modified} />
    </svg>
  );
}

export function StageIcon({ staged }: { staged: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={staged ? "M8 12.5v-7M5 8.5l3-3 3 3M3 2.5h10" : "M8 2.5v7M5 6.5l3 3 3-3M3 12.5h10"} />
    </svg>
  );
}

export function FolderRows({
  node,
  descending,
  renderFile,
  path,
  prefix,
  group,
  disabled,
  onAction,
}: {
  node: FileTree;
  descending: boolean;
  renderFile: (file: ChangedFile) => React.ReactNode;
  path: string;
  prefix: string;
  group: FileGroupName | "commit";
  disabled?: boolean;
  onAction?: (paths: string[] | null, group: FileGroupName, folder?: string) => void;
}) {
  const { t, locale } = useI18n();
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  const direction = descending ? -1 : 1;
  return (
    <>
      {[...node.folders]
        .sort(([a], [b]) => direction * collator.compare(a, b))
        .map(([name, folder]) => {
          const files = onAction ? folderFiles(folder) : [];
          const folderPath = prefix ? `${prefix}/${name}` : name;
          const label = t(group === "staged" ? "changes.unstageFolder" : "changes.stageFolder", {
            count: files.length,
          });
          return (
            <li className="file-folder" key={name} data-folder-path={folderPath} data-file-group={group}>
              <LayoutDetails section={`${path}/${name}`} defaultOpen={group === "commit"}>
                <summary>
                  <Icon name="folder-open" size={14} /> {name}
                  {onAction && group !== "commit" && group !== "conflicts" && (
                    <button
                      className={`folder-stage-action ${group === "staged" ? "unstage-action" : "stage-action"}`}
                      disabled={disabled}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onAction(
                          files.map((file) => file.path),
                          group,
                          folderPath,
                        );
                      }}
                      aria-label={`${label}: ${name}`}
                      title={label}
                    >
                      <StageIcon staged={group === "staged"} />
                    </button>
                  )}
                </summary>
                <ul>
                  <FolderRows
                    node={folder}
                    descending={descending}
                    renderFile={renderFile}
                    path={`${path}/${name}`}
                    prefix={folderPath}
                    group={group}
                    disabled={disabled}
                    onAction={onAction}
                  />
                </ul>
              </LayoutDetails>
            </li>
          );
        })}
      {[...node.files].sort((a, b) => direction * collator.compare(a.path, b.path)).map(renderFile)}
    </>
  );
}
