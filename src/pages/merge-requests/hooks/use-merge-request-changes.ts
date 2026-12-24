import type { FileDiff } from "@/core/diff/diff";
import type { ChangedFile } from "@/core/git/worktree";
import type { HostTarget } from "@/core/hosting/hosting";
import mergeRequestsApi from "../services/api";
import type { DiffRefs } from "../types/merge-requests.types";
import { useLoaded, type Loaded } from "@/core/utils/use-loaded";

const asText = <T>(loaded: Loaded<T> | null) =>
  loaded && { ...loaded, error: loaded.error === null ? null : String(loaded.error) };

export function useMergeRequestFiles(target: HostTarget, iid: number, refs: DiffRefs, attempt: number) {
  const { path, remote, provider } = target;
  const args = { path, remote, provider, iid, base: refs.base_sha, head: refs.head_sha };
  return asText(useLoaded<ChangedFile[]>(JSON.stringify([args, attempt]), () => mergeRequestsApi.files(args)));
}

export function useMergeRequestDiff(path: string, refs: DiffRefs, filePath: string | null, ignoreWhitespace: boolean) {
  const args = { path, base: refs.base_sha, head: refs.head_sha, filePath: filePath ?? "", ignoreWhitespace };
  return asText(
    useLoaded<FileDiff>(filePath === null ? null : JSON.stringify(args), () => mergeRequestsApi.diff(args)),
  );
}
