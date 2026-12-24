import type { ReactNode } from "react";
import { useI18n } from "@/core/i18n/i18n";
import type { ComposerState } from "../hooks/use-composer";
import type { MergeRequest } from "../types/merge-requests.types";

const signIn = ["glab", "gh"]
  .flatMap((cli) => [`${cli}_auth`, `${cli}_missing`, `${cli}_timeout`])
  .concat("unauthorized", "not_connected");

export default function ComposerNotice({
  composer,
  promotion,
  onPush,
  onSettings,
  onCompare,
  onOpen,
}: {
  composer: ComposerState;
  promotion: boolean;
  onPush?: () => void;
  onSettings: () => void;
  onCompare?: () => void;
  onOpen: (request: MergeRequest) => void;
}) {
  const { t } = useI18n();
  const { error, failure, preview, block, phase, existing, notice, source, targetBranch, local } = composer;
  const branches = { source: source ?? "", target: targetBranch ?? "" };
  const row = (key: string, alert: boolean, text: ReactNode, actions?: ReactNode) => (
    <div key={key} className="merge-request-failed" role={alert ? "alert" : "status"}>
      <span>{text}</span>
      {actions}
    </div>
  );
  const button = (label: string, run: () => void) => (
    <button key={label} type="button" onClick={run}>
      {t(label)}
    </button>
  );
  const push = onPush ? button("mergeRequests.compose.push", onPush) : null;
  const problem = failure ?? error ?? (block === "unavailable" ? (preview?.comparisonError ?? null) : null);
  const describe = (code: string, reason?: string | null) => (
    <>
      {t(`gitlab.error.${code}`)}
      {reason && ` ${reason}`}
    </>
  );
  const rows: ReactNode[] = [];
  if (phase === "unknown")
    rows.push(
      row(
        "unknown",
        true,
        t("mergeRequests.compose.unknownHint", branches),
        button("mergeRequests.compose.checkStatus", () => void composer.checkStatus()),
      ),
    );
  if (problem?.code === "source_missing" && !failure)
    rows.push(
      row(
        "push",
        true,
        <>
          {t("mergeRequests.compose.notPushed", branches)} {!onPush && t("mergeRequests.compose.pushFirst", branches)}
        </>,
        <>
          {push}
          {button("common.retry", composer.recheck)}
        </>,
      ),
    );
  else if (problem)
    rows.push(
      row(
        "problem",
        true,
        <>
          {block === "unavailable" && !failure && !error && <strong>{t("mergeRequests.compose.unavailable")} </strong>}
          {describe(problem.code, problem.reason)}
        </>,
        <>
          {signIn.includes(problem.code) && button("mergeRequests.compose.reconnect", onSettings)}
          {phase === "idle" && button("common.retry", composer.recheck)}
          {onCompare && button("pipelines.openInGitlab", onCompare)}
        </>,
      ),
    );
  else if (block === "unavailable")
    rows.push(
      row(
        "unavailable",
        true,
        <>
          <strong>{t("mergeRequests.compose.unavailable")}</strong> {t("mergeRequests.compose.unavailableHint")}
        </>,
        <>
          {button("common.retry", composer.recheck)}
          {onCompare && button("pipelines.openInGitlab", onCompare)}
        </>,
      ),
    );
  for (const request of existing)
    rows.push(
      <div key={request.iid} className="merge-request-failed" role="status">
        <span>
          {t(request.draft ? "mergeRequests.compose.existingDraft" : "mergeRequests.compose.existing", branches)}{" "}
          <strong>
            {t("mergeRequests.number", { iid: request.iid })} {request.title}
          </strong>
          {request.author && ` · ${request.author.name || request.author.username}`}
        </span>
        <button type="button" onClick={() => onOpen(request)}>
          {t("mergeRequests.compose.view", { iid: request.iid })}
        </button>
      </div>,
    );
  if (block === "pick" || (promotion && block === "chooseSource"))
    rows.push(row("pick", false, t("mergeRequests.compose.pickHint", branches)));
  if (block === "identical") rows.push(row("identical", false, t("mergeRequests.compose.identical", branches)));
  if (block === "sameBranch") rows.push(row("same", true, t("mergeRequests.compose.sameBranch")));
  if (block === "diverged")
    rows.push(
      row(
        "diverged",
        true,
        local?.behind
          ? t("mergeRequests.compose.diverged", { ...branches, ahead: local.ahead ?? 0, behind: local.behind })
          : t("mergeRequests.compose.divergedUnknown", { ...branches, ahead: local?.ahead ?? 0 }),
        button("mergeRequests.compose.useServer", composer.acceptServer),
      ),
    );
  if (!block && local?.ahead && local.behind === 0)
    rows.push(row("unpushed", false, t("mergeRequests.compose.unpushed", { ...branches, count: local.ahead }), push));
  if (composer.confirmTarget) rows.push(row("default", false, t("mergeRequests.compose.checkTarget", branches)));
  if (notice) rows.push(row("notice", notice === "stale", t(`mergeRequests.compose.${notice}`)));
  return rows.length ? <div className="composer-notices">{rows}</div> : null;
}
