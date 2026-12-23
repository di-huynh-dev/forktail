import { useEffect, useState } from "react";
import changesApi from "../services/api";
import type { CommitCheck } from "../types/changes.types";

type Checked = { scope: string; check: CommitCheck | null; failed: boolean };

export function useCommitCheck({
  path,
  amendHead,
  stageAll,
  enabled,
  revision,
}: {
  path: string;
  amendHead: string | null;
  stageAll: boolean;
  enabled: boolean;
  revision: string;
}): Checked | null {
  const scope = JSON.stringify([path, amendHead, stageAll]);
  const [checked, setChecked] = useState<Checked | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    changesApi.commitCheck({ path, amendHead, stageAll }).then(
      (check) => active && setChecked({ scope, check, failed: false }),
      () => active && setChecked({ scope, check: null, failed: true }),
    );
    return () => {
      active = false;
    };
  }, [scope, path, amendHead, stageAll, enabled, revision]);
  return checked?.scope === scope ? checked : null;
}
