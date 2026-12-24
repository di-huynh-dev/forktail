import pipelinesApi from "../services/api";
import { showToast } from "@/core/components/feedback/Toasts";
import {
  gitHubError,
  type GitHubError,
  type GitHubJob,
  type GitHubRun,
  type GitHubRunDetail,
} from "@/core/github/github";
import { uncertainWrite } from "@/core/hosting/hosting";
import { useI18n } from "@/core/i18n/i18n";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { PipelineFilter } from "../components/PipelineShared";
import type { JobLog } from "@/core/gitlab/gitlab";

export function useGitHubRunActions({
  writing,
  readBusy,
  uncertain,
  setWriteBusy,
  setError,
  setActionError,
  targetKey,
  mounted,
  finishedDetails,
  setDispatchOpen,
  setCancelRun,
  setPageNumber,
  setChosen,
  setLogSelection,
  branch,
  setFilter,
  dispatchFollowups,
  force,
  setTick,
  retryAt,
  setUncertain,
  selected,
  finishedLogs,
}: {
  writing: RefObject<boolean>;
  readBusy: boolean;
  uncertain: boolean;
  setWriteBusy: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<GitHubError | null>>;
  setActionError: Dispatch<SetStateAction<GitHubError | null>>;
  targetKey: string;
  mounted: RefObject<boolean>;
  finishedDetails: RefObject<Map<string, GitHubRunDetail>>;
  setDispatchOpen: Dispatch<SetStateAction<boolean>>;
  setCancelRun: Dispatch<SetStateAction<GitHubRun | null>>;
  setPageNumber: Dispatch<SetStateAction<number>>;
  setChosen: Dispatch<SetStateAction<number | null>>;
  setLogSelection: Dispatch<SetStateAction<{ target: string; runId: number; job: GitHubJob } | null>>;
  branch: string | null;
  setFilter: Dispatch<SetStateAction<PipelineFilter>>;
  dispatchFollowups: RefObject<number[]>;
  force: RefObject<boolean>;
  setTick: Dispatch<SetStateAction<number>>;
  retryAt: RefObject<number>;
  setUncertain: Dispatch<SetStateAction<boolean>>;
  selected: number | null;
  finishedLogs: RefObject<Map<string, JobLog>>;
}) {
  const { t } = useI18n();
  async function actRun(
    action: "cancel" | "rerun" | "rerun_failed" | "dispatch",
    opts: { runId?: number; workflowId?: number; reference?: string; inputs?: Record<string, string> } = {},
  ) {
    if (writing.current || readBusy || (action === "dispatch" && uncertain)) return;
    writing.current = true;
    setWriteBusy(true);
    setError(null);
    setActionError(null);
    try {
      await pipelinesApi.githubRunAction({
        target: JSON.parse(targetKey),
        action,
        runId: opts.runId ?? null,
        workflowId: opts.workflowId ?? null,
        reference: opts.reference ?? null,
        inputs: opts.inputs ?? null,
      });
      if (!mounted.current) return;
      if (opts.runId) finishedDetails.current.delete(`${targetKey}|${opts.runId}`);
      setDispatchOpen(false);
      setCancelRun(null);
      if (action === "dispatch") {
        setPageNumber(1);
        setChosen(null);
        setLogSelection(null);
        if (branch && opts.reference && opts.reference !== branch) setFilter("all");
        // GitHub dispatch returns 204 No Content and queues the run asynchronously: schedule short follow-up refreshes.
        for (const id of dispatchFollowups.current) window.clearTimeout(id);
        dispatchFollowups.current = [2500, 6500].map((ms) =>
          window.setTimeout(() => {
            if (mounted.current && !writing.current) {
              force.current = true;
              setTick((v) => v + 1);
            }
          }, ms),
        );
      }
      showToast({
        text: t(
          action === "dispatch"
            ? "github.workflowDispatched"
            : action === "cancel"
              ? "pipelines.cancelRequested"
              : "pipelines.retryRequested",
        ),
      });
    } catch (cause) {
      if (!mounted.current) return;
      const failure = gitHubError(cause);
      setActionError(failure);
      if (failure.retryAfter) retryAt.current = Date.now() + failure.retryAfter * 1000;
      if (action === "dispatch" && uncertainWrite(cause)) {
        setUncertain(true);
        setDispatchOpen(false);
      }
      setCancelRun(null);
    } finally {
      writing.current = false;
      if (mounted.current) {
        setWriteBusy(false);
        force.current = true;
        setTick((v) => v + 1);
      }
    }
  }

  async function rerunJob(job: GitHubJob) {
    if (writing.current || readBusy || !selected) return;
    writing.current = true;
    setWriteBusy(true);
    setError(null);
    setActionError(null);
    try {
      await pipelinesApi.githubJobAction({ target: JSON.parse(targetKey), action: "rerun", jobId: job.id });
      if (!mounted.current) return;
      finishedDetails.current.delete(`${targetKey}|${selected}`);
      finishedLogs.current.delete(`${targetKey}|${job.id}`);
      showToast({ text: t("pipelines.job.retryRequested", { name: job.name }) });
    } catch (cause) {
      if (!mounted.current) return;
      const failure = gitHubError(cause);
      setActionError(failure);
      if (failure.retryAfter) retryAt.current = Date.now() + failure.retryAfter * 1000;
    } finally {
      writing.current = false;
      if (mounted.current) {
        setWriteBusy(false);
        force.current = true;
        setTick((v) => v + 1);
      }
    }
  }
  return { actRun, rerunJob };
}
