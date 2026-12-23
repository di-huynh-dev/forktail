import { useEffect, useMemo, useState } from "react";
import { installedEditors, useExternalTools } from "@/core/services/external-tools";
import { workspaceEditors } from "@/pages/dashboard/utils/editors";

export function useWorkspaceEditors() {
  const { editor } = useExternalTools();
  const [installed, setInstalled] = useState<string[]>([]);
  useEffect(() => {
    void installedEditors().then(setInstalled);
  }, []);
  return useMemo(() => workspaceEditors(installed, editor), [installed, editor]);
}
