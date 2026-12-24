import { useId, useRef } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { HostWording } from "@/core/hosting/wording";
import { useI18n } from "@/core/i18n/i18n";
import { useEnvironmentBoard } from "../hooks/use-environment-board";
import type { EnvironmentRepository, Promotion, WaitingRequests } from "../types/environments.types";
import EnvironmentTable from "./EnvironmentTable";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./EnvironmentBoard.css";

export default function EnvironmentBoard({
  groupName,
  repositories,
  busyPaths,
  onOperation,
  onRefreshPath,
  onClose,
  waiting,
  hostOf,
  onOpenRequest,
  onPromote,
}: {
  groupName: string | null;
  repositories: EnvironmentRepository[];
  busyPaths: Set<string>;
  onOperation: (path: string, busy: boolean) => void;
  onRefreshPath: (path: string) => void;
  onClose: () => void;
  waiting: WaitingRequests;
  hostOf: (path: string) => HostWording;
  onOpenRequest: (path: string, iid: number) => void;
  onPromote?: (path: string, promotion: Promotion) => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const dialog = useModalDialog();
  const fetchButton = useRef<HTMLButtonElement>(null);
  const board = useEnvironmentBoard({ repositories, busyPaths, onOperation, onRefreshPath });
  const done = repositories.filter(({ path }) => board.rows[path] && !board.rows[path].loading).length;
  const reading = done < repositories.length;
  return (
    <dialog
      ref={dialog}
      className="git-dialog environment-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="cloud" size={14} />
        </span>
        <div>
          <h2 id={titleId}>{t("environments.title")}</h2>
          <p role="status">
            {groupName ?? t("groups.ungrouped")} ·{" "}
            {reading
              ? t("environments.reading", { done, count: repositories.length })
              : t("environments.repositoryCount", { count: repositories.length })}
          </p>
        </div>
      </header>
      <div className="environment-body">
        <EnvironmentTable
          repositories={repositories}
          rows={board.rows}
          waiting={waiting}
          hostOf={hostOf}
          onOpenRequest={onOpenRequest}
          onPromote={onPromote}
          profiles={board.saved}
          saveError={board.saveError}
          onSave={board.saveProfile}
          detail={board.detail}
          fetching={board.fetching}
          onToggle={(path, comparison) => void board.toggleDetail(path, comparison)}
          onProduction={board.chooseProduction}
          onRetry={(path) => {
            fetchButton.current?.focus();
            void board.load(path);
          }}
        />
      </div>
      <p className="dialog-note">
        <Icon name="info" size={14} />
        {t("environments.countHint")}
      </p>
      <footer>
        <button
          ref={fetchButton}
          type="button"
          data-autofocus
          aria-disabled={board.fetching}
          title={t("groups.fetchAllDescription")}
          onClick={() => void board.fetchAll()}
        >
          <Icon name="refresh-cw" size={14} />
          {board.fetching ? t("groups.fetching") : t("environments.fetchAll")}
        </button>
        <button type="button" onClick={onClose}>
          {t("common.close")}
        </button>
      </footer>
    </dialog>
  );
}
