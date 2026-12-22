import gitApi from "@/core/services/git.api";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/core/i18n/i18n";
import "@/core/components/dialog/RepositoryDialogs.css";
import type { PullResult } from "@/core/types/git.types";

type PullRequest = { branch: string; remote: string | null; targetBranch: string | null; mode: string };

export function usePull(path: string) {
  const { t } = useI18n();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<string | null>(null);
  const [choice, setChoice] = useState<{ resolve: (mode: string) => void } | null>(null);
  useEffect(() => {
    active.current = path;
    return () => {
      active.current = null;
    };
  }, [path]);
  useEffect(() => {
    if (!choice) return;
    const element = dialog.current!;
    element.showModal();
    return () => {
      element.close();
      choice.resolve("");
    };
  }, [choice, path]);

  async function runPull(request: PullRequest): Promise<PullResult | null> {
    const result = await gitApi.pull({ path, ...request });
    if (result.status !== "confirmation") return result;
    if (active.current !== path) return null;
    const mode = await new Promise<string>((resolve) => setChoice({ resolve }));
    setChoice(null);
    if (mode !== "merge" && mode !== "rebase") return null;
    return (await gitApi.pull({ path, ...request, mode, confirmed: result.confirmation })) as PullResult;
  }

  const pullDialog = choice && (
    <dialog
      key={path}
      ref={dialog}
      className="git-dialog"
      aria-labelledby={title}
      onKeyDown={(event) => event.stopPropagation()}
      onClose={(event) => choice.resolve(event.currentTarget.returnValue)}
    >
      <form method="dialog">
        <h2 id={title}>{t("pull.diverged.title")}</h2>
        <p>{t("pull.diverged.merge")}</p>
        <p>{t("pull.diverged.rebase")}</p>
        <footer>
          <button value="cancel">{t("common.cancel")}</button>
          <button className="primary" value="merge">
            {t("pull.diverged.chooseMerge")}
          </button>
          <button value="rebase">{t("pull.diverged.chooseRebase")}</button>
        </footer>
      </form>
    </dialog>
  );
  return { runPull, pullDialog };
}
