import { useEffect, useId, useRef } from "react";
import { useModalDialog } from "@/core/components/dialog/use-modal-dialog";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import type { PullPlan, PullState } from "../types/dashboard.types";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./PullDialog.css";

export default function PullDialog({
  state,
  chosen,
  onChoose,
  onConfirm,
  onOpen,
  onClose,
}: {
  state: PullState;
  chosen: Set<string>;
  onChoose: (path: string, chosen: boolean) => void;
  onConfirm: () => void;
  onOpen: (path: string) => void;
  onClose: () => void;
}) {
  const { t, message } = useI18n();
  const titleId = useId();
  const dialog = useModalDialog();
  const close = useRef<HTMLButtonElement>(null);
  const running = state.step === "pulling";
  useEffect(() => {
    if (state.step === "pulling") dialog.current?.focus();
    if (state.step === "done") close.current?.focus();
  }, [state.step, dialog]);
  const plan = state.step === "checking" ? null : state.plan;
  const count = plan?.ready.filter(({ path }) => chosen.has(path)).length ?? 0;

  const summary = () => {
    if (state.step === "checking") return t("dashboard.pull.checking", { done: state.done, total: state.total });
    if (state.step === "pulling") return t("dashboard.pull.running", { done: state.done, total: state.total });
    if (state.step === "done") {
      const failed = state.results.filter(({ error }) => error).length;
      const moved = state.results.length - failed;
      return [
        ...(moved || !failed ? [t("dashboard.pull.moved", { count: moved })] : []),
        ...(failed ? [t("dashboard.pull.failed", { count: failed })] : []),
      ].join(", ");
    }
    const { ready, skipped, current } = state.plan;
    const staying = skipped.length + current;
    return ready.length
      ? [
          t("dashboard.pull.canMove", { count: ready.length }),
          ...(staying ? [t("dashboard.pull.staying", { count: staying })] : []),
        ].join(", ")
      : t("dashboard.pull.nothing");
  };
  const name = (path: string, label: string) => (
    <button type="button" title={t("dashboard.pull.openNamed", { name: label })} onClick={() => onOpen(path)}>
      {label}
    </button>
  );
  const notPulled = ({ skipped, current }: PullPlan) => (
    <>
      {skipped.length > 0 && (
        <section>
          <h3>{t("dashboard.pull.notMoving")}</h3>
          <ul className="pull-skipped">
            {skipped.map(({ path, name: label, reason, detail }) => (
              <li key={path} title={path}>
                {name(path, label)}
                <span>
                  {t(`dashboard.skip.${reason}`)}
                  {detail && <small>{message(detail)}</small>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {current > 0 && <p className="pull-current">{t("dashboard.pull.current", { count: current })}</p>}
    </>
  );

  return (
    <dialog
      ref={dialog}
      className="git-dialog pull-dialog"
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-busy={state.step === "checking" || running}
      onCancel={(event) => {
        event.preventDefault();
        if (!running) onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="dialog-header">
        <span className="dialog-glyph">
          <Icon name="arrow-down-to-line" size={14} />
        </span>
        <div>
          <h2 id={titleId}>{t("dashboard.pull.title")}</h2>
          <p role="status">{summary()}</p>
        </div>
      </header>
      <div className="pull-body">
        {(state.step === "checking" || state.step === "pulling") && (
          <progress aria-label={summary()} value={state.done} max={state.total} />
        )}
        {state.step === "checking" && <p className="pull-current">{t("dashboard.pull.checkingHint")}</p>}
        {plan && state.step !== "done" && plan.ready.length > 0 && (
          <section>
            <h3>{t("dashboard.pull.ready")}</h3>
            <ul className="pull-ready">
              {plan.ready.map(({ path, name: label, branch, source, commits, untracked }) => (
                <li key={path} title={path}>
                  <label>
                    <input
                      type="checkbox"
                      checked={chosen.has(path)}
                      disabled={running}
                      onChange={(event) => onChoose(path, event.target.checked)}
                    />
                    <span className="pull-name">{label}</span>
                    <span className="pull-branches">
                      {branch} ← {source}
                    </span>
                    <span className="pull-commits">
                      {t("dashboard.pull.commits", { count: commits })}
                      {untracked > 0 && <small>{t("dashboard.pull.untracked", { count: untracked })}</small>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}
        {state.step === "done" && (
          <ul className="pull-results">
            {state.results.map(({ path, name: label, branch, commits, error }) => (
              <li key={path} title={path} data-failed={error ? true : undefined}>
                <Icon name={error ? "triangle-alert" : "check"} size={14} />
                {name(path, label)}
                <span>
                  <span className="pull-branches">{branch}</span>{" "}
                  {error ? message(error) : t("dashboard.pull.movedBy", { count: commits })}
                </span>
              </li>
            ))}
          </ul>
        )}
        {plan && notPulled(plan)}
      </div>
      {state.step === "review" && plan!.ready.length > 0 && (
        <p className="dialog-note">
          <Icon name="info" size={14} />
          {t("dashboard.pull.rule")}
        </p>
      )}
      <footer>
        <button ref={close} type="button" data-autofocus disabled={running} onClick={onClose}>
          {state.step === "checking" || (state.step === "review" && plan!.ready.length > 0)
            ? t("common.cancel")
            : t("common.close")}
        </button>
        {state.step === "review" && plan!.ready.length > 0 && (
          <button type="button" className="primary" disabled={!count} onClick={onConfirm}>
            {t("dashboard.pull.confirm", { count })}
          </button>
        )}
      </footer>
    </dialog>
  );
}
