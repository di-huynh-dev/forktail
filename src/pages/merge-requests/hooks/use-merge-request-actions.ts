import { gitLabError, uncertainWrite, type GitLabTarget } from "@/core/gitlab/gitlab";
import { useI18n } from "@/core/i18n/i18n";
import mergeRequestsApi from "../services/api";
import type { NewPosition } from "../types/merge-requests.types";

export function useMergeRequestActions(target: GitLabTarget, iid: number, refresh: () => Promise<void>) {
  const { t } = useI18n();
  const ref = { target, iid };
  const send = async (work: Promise<unknown>, uncertain = "mergeRequests.uncertain") => {
    try {
      await work;
      void refresh();
      return null;
    } catch (cause) {
      const error = gitLabError(cause);
      void refresh();
      return [t(`gitlab.error.${error.code}`), error.reason, uncertainWrite(cause) && t(uncertain)]
        .filter(Boolean)
        .join("\n");
    }
  };
  return {
    comment: (body: string, position: NewPosition | null) => send(mergeRequestsApi.comment({ ...ref, body, position })),
    onReply: (discussion: string, body: string) => send(mergeRequestsApi.reply({ ...ref, discussion, body })),
    onResolve: (discussion: string, resolved: boolean) =>
      send(mergeRequestsApi.resolve({ ...ref, discussion, resolved })),
    approve: (sha: string | null) => send(mergeRequestsApi.approve({ ...ref, sha })),
    merge: (sha: string, removeSource: boolean) =>
      send(mergeRequestsApi.merge({ ...ref, sha, removeSource }), "mergeRequests.mergeUncertain"),
  };
}
