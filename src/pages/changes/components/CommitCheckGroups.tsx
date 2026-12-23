import { useState } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import { megabyte, type CheckGroup } from "../utils/checklist";

const listed = 5;

function CheckGroupRow({ group, review, files }: CheckGroup) {
  const { t, locale } = useI18n();
  const [all, setAll] = useState(false);
  return (
    <li data-review={review || undefined}>
      <strong>
        <Icon name={review ? "triangle-alert" : "info"} size={12} />
        {t(`commitChecklist.group.${group}`)}
      </strong>
      <ul>
        {files.slice(0, all ? files.length : listed).map(({ path, originalPath, status, size }) => (
          <li key={path} title={originalPath ? `${originalPath} → ${path}` : path}>
            <code>{path}</code>
            <small>
              {t(`fileStatus.${status}`)}
              {group === "large" &&
                size !== null &&
                ` · ${(size / megabyte).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`}
            </small>
          </li>
        ))}
      </ul>
      {!all && files.length > listed && (
        <button type="button" onClick={() => setAll(true)}>
          {t("commitChecklist.more", { count: files.length - listed })}
        </button>
      )}
    </li>
  );
}

export function CommitCheckGroups({ groups }: { groups: CheckGroup[] }) {
  return (
    <ul className="commit-check-groups">
      {groups.map((group) => (
        <CheckGroupRow key={group.group} {...group} />
      ))}
    </ul>
  );
}
