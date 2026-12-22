import { useEffect, useState } from "react";
import type { FileDiff } from "@/core/diff/diff";
import type { ChangedFile } from "@/core/git/worktree";
import type { GitLabTarget } from "@/core/gitlab/gitlab";
import mergeRequestsApi from "../services/api";
import type { DiffRefs } from "../types/merge-requests.types";

type Loaded<T> = { key: string; value: T | null; error: string | null };

function useLoaded<T>(key: string | null, load: () => Promise<T>) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  useEffect(() => {
    if (key === null) return;
    let active = true;
    load().then(
      (value) => active && setLoaded({ key, value, error: null }),
      (cause) => active && setLoaded({ key, value: null, error: String(cause) }),
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return loaded?.key === key ? loaded : null;
}

export function useMergeRequestFiles(target: GitLabTarget, iid: number, refs: DiffRefs, attempt: number) {
  const { path, remote } = target;
  const args = { path, remote, iid, base: refs.base_sha, head: refs.head_sha };
  return useLoaded<ChangedFile[]>(JSON.stringify([args, attempt]), () => mergeRequestsApi.files(args));
}

export function useMergeRequestDiff(path: string, refs: DiffRefs, filePath: string | null, ignoreWhitespace: boolean) {
  const args = { path, base: refs.base_sha, head: refs.head_sha, filePath: filePath ?? "", ignoreWhitespace };
  return useLoaded<FileDiff>(filePath === null ? null : JSON.stringify(args), () => mergeRequestsApi.diff(args));
}
