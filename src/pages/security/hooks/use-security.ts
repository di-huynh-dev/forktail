import { useCallback, useEffect, useRef, useState } from "react";
import { decodeMessage } from "@/core/i18n/i18n";
import securityApi from "../services/api";
import type { ScanPreview, SecurityReport, Verdict } from "../types/security.types";
import { addProgress, type ToolProgress } from "../utils/report";

export function useSecurity({
  path,
  visible,
  onScanningChange,
}: {
  path: string;
  visible: boolean;
  onScanningChange: (scanning: boolean) => void;
}) {
  const [report, setReport] = useState<SecurityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<ScanPreview | null>(null);
  const [progress, setProgress] = useState<ToolProgress[] | null>(null);
  const [stopping, setStopping] = useState(false);
  const scanning = useRef(false);

  const load = useCallback(async () => {
    try {
      const saved = await securityApi.report({ path });
      if (!scanning.current) setReport(saved);
      setError(null);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  useEffect(
    () => () => {
      if (scanning.current) void securityApi.cancel({ path }).catch(() => {});
    },
    [path],
  );

  const scan = useCallback(
    async (online: boolean) => {
      if (scanning.current) return;
      scanning.current = true;
      setPreview(null);
      setError(null);
      setStopping(false);
      setProgress([]);
      onScanningChange(true);
      try {
        setReport(
          await securityApi.scan({ path, online }, (event) =>
            setProgress((entries) => entries && addProgress(entries, event)),
          ),
        );
      } catch (failure) {
        if (decodeMessage(failure)?.key !== "security.error.cancelled") setError(String(failure));
      } finally {
        scanning.current = false;
        setProgress(null);
        onScanningChange(false);
      }
    },
    [path, onScanningChange],
  );

  const prepare = useCallback(async () => {
    setPreparing(true);
    setError(null);
    try {
      const next = await securityApi.preview({ path });
      if (next.requests.length || !next.tools.length) setPreview(next);
      else void scan(false);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setPreparing(false);
    }
  }, [path, scan]);

  const stop = useCallback(() => {
    setStopping(true);
    void securityApi.cancel({ path }).catch((failure) => {
      setStopping(false);
      setError(String(failure));
    });
  }, [path]);

  const decide = useCallback(
    async (verdict: Verdict): Promise<string | null> => {
      try {
        setReport(await securityApi.decide({ path, verdict }));
        return null;
      } catch (failure) {
        return String(failure);
      }
    },
    [path],
  );

  return {
    report,
    loading,
    error,
    setError,
    preparing,
    preview,
    closePreview: () => setPreview(null),
    progress,
    stopping,
    load,
    prepare,
    scan,
    stop,
    decide,
  };
}
