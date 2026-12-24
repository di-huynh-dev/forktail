import { hostError, uncertainWrite, type HostTarget } from "@/core/hosting/hosting";
import { useI18n } from "@/core/i18n/i18n";
import mergeRequestsApi from "../services/api";
import type { MergeMethod, NewPosition } from "../types/merge-requests.types";
import type { Sent } from "../utils/review-send";

export function useMergeRequestActions(target: HostTarget, iid: number, refresh: () => Promise<void>) {
  const { t } = useI18n();
  const ref = { target, iid };
  const describe = (cause: unknown, uncertain = "mergeRequests.uncertain") => {
    const error = hostError(cause);
    return [t(`gitlab.error.${error.code}`), error.reason, uncertainWrite(cause) && t(uncertain)]
      .filter(Boolean)
      .join("\n");
  };
  const send = async (work: Promise<unknown>, uncertain?: string) => {
    try {
      await work;
      void refresh();
      return null;
    } catch (cause) {
      void refresh();
      return describe(cause, uncertain);
    }
  };
  return {
    comment: (body: string, position: NewPosition | null) => send(mergeRequestsApi.comment({ ...ref, body, position })),
    post: async (body: string, position: NewPosition | null): Promise<Sent> => {
      try {
        await mergeRequestsApi.comment({ ...ref, body, position });
        return { sent: "yes", reason: null };
      } catch (cause) {
        return { sent: uncertainWrite(cause) ? "unsure" : "no", reason: describe(cause) };
      }
    },
    onReply: (discussion: string, body: string) => send(mergeRequestsApi.reply({ ...ref, discussion, body })),
    onResolve: (discussion: string, resolved: boolean) =>
      send(mergeRequestsApi.resolve({ ...ref, discussion, resolved })),
    approve: (sha: string | null) => send(mergeRequestsApi.approve({ ...ref, sha })),
    merge: async (sha: string, removeSource: boolean, method: MergeMethod | null) => {
      let sourceKept = false;
      const merged = mergeRequestsApi.merge({ ...ref, sha, removeSource, method }).then((result) => {
        sourceKept = !!result?.sourceKept;
      });
      const failure = await send(merged, "mergeRequests.mergeUncertain");
      return { failure, sourceKept };
    },
  };
}
