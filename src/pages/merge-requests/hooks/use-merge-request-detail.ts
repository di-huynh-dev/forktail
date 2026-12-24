import { useCallback, useEffect, useRef, useState } from "react";
import { pollDelay } from "@/core/gitlab/gitlab";
import { hostError, type HostError, type HostTarget } from "@/core/hosting/hosting";
import mergeRequestsApi from "../services/api";
import type { MergeRequestDetail } from "../types/merge-requests.types";
import { isChecking } from "../utils/merge";
import { usePolling } from "@/core/utils/use-polling";

export function useMergeRequestDetail(target: HostTarget, iid: number, active: boolean) {
  const [detail, setDetail] = useState<MergeRequestDetail | null>(null);
  const [error, setError] = useState<HostError | null>(null);
  const [loading, setLoading] = useState(true);
  const runs = useRef(0);
  const targetKey = JSON.stringify(target);
  const refresh = useCallback(async () => {
    const run = ++runs.current;
    setLoading(true);
    try {
      const value = await mergeRequestsApi.detail({ target: JSON.parse(targetKey), iid });
      if (runs.current !== run) return;
      setDetail(value);
      setError(null);
    } catch (cause) {
      if (runs.current === run) setError(hostError(cause));
    } finally {
      if (runs.current === run) setLoading(false);
    }
  }, [targetKey, iid]);
  useEffect(() => {
    if (!active) return;
    void refresh();
    return () => {
      runs.current++;
    };
  }, [refresh, active]);
  usePolling(() => void refresh(), !active ? null : detail && isChecking(detail.request) ? 5000 : pollDelay(false));
  return { detail, error, loading, refresh };
}
