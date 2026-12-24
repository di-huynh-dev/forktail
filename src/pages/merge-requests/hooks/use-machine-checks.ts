import type { HostTarget } from "@/core/hosting/hosting";
import { useLoaded } from "@/core/utils/use-loaded";
import mergeRequestsApi from "../services/api";
import type { DiffRefs } from "../types/merge-requests.types";
import type { MachineReport } from "../types/review.types";

export function useMachineChecks(
  { path, remote, provider }: HostTarget,
  iid: number,
  refs: DiffRefs | null,
  targetBranch: string,
  attempt: number,
) {
  const args = refs && { path, remote, provider, iid, base: refs.base_sha, head: refs.head_sha, targetBranch };
  const loaded = useLoaded<MachineReport>(args && JSON.stringify([args, attempt]), () =>
    mergeRequestsApi.checks(args!),
  );
  return loaded && { report: loaded.value, error: loaded.error === null ? null : String(loaded.error) };
}
