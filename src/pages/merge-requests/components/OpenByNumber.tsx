import { useId, useRef, useState } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { SearchSelect } from "@/core/components/select/SearchSelect";
import { useI18n } from "@/core/i18n/i18n";
import type { SelectedRequest } from "../types/merge-requests.types";
import { openTarget, readRequest, type OpenProject } from "../utils/request-number";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./OpenByNumber.css";

export default function OpenByNumber({
  projects,
  onOpen,
  onClose,
}: {
  projects: OpenProject[];
  onOpen: (selected: SelectedRequest) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useModalDialog();
  const field = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState(projects.length === 1 ? projects[0].path : "");
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const { project, iid, reason } = openTarget(projects, path, text);
  const linked = !!readRequest(text)?.page;
  const failure = tried && reason;
  return (
    <dialog
      ref={dialog}
      className="git-dialog open-by-number"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (project && iid !== null) return onOpen({ path: project.path, iid });
          setTried(true);
          if (reason === "chooseProject") dialog.current?.querySelector<HTMLElement>(".search-select-trigger")?.focus();
          else field.current?.focus();
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="git-pull-request" size={14} />
          </span>
          <h2 id={id}>{t("mergeRequests.openByNumber.title")}</h2>
        </header>
        <fieldset>
          <div className="search-field">
            {t("mergeRequests.project")}
            <SearchSelect
              label={t("mergeRequests.project")}
              value={(linked ? project?.path : path) ?? ""}
              options={projects.map((item) => ({ value: item.path, label: item.name, description: item.project }))}
              placeholder={t("mergeRequests.compose.findProject")}
              emptyLabel={t("mergeRequests.compose.chooseProject")}
              noResultsLabel={t("mergeRequests.compose.noProjects")}
              disabled={linked}
              onChange={setPath}
            />
          </div>
          <label>
            {t("mergeRequests.openByNumber.field")}
            <input
              ref={field}
              data-autofocus
              value={text}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={failure && failure !== "chooseProject" ? true : undefined}
              aria-describedby={`${id}-hint`}
              onChange={(event) => {
                setText(event.target.value);
                setTried(false);
              }}
            />
          </label>
          <p
            id={`${id}-hint`}
            className={failure ? "error" : "open-by-number-hint"}
            role={failure ? "alert" : undefined}
          >
            {t(`mergeRequests.openByNumber.${failure || "hint"}`)}
          </p>
          <footer>
            <span className="dialog-spacer" />
            <button type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button
              className="primary"
              aria-disabled={!!reason}
              title={reason ? t(`mergeRequests.openByNumber.${reason}`) : undefined}
            >
              {t("common.open")}
            </button>
          </footer>
        </fieldset>
      </form>
    </dialog>
  );
}
