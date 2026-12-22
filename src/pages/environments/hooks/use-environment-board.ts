import { useCallback, useEffect, useRef, useState } from "react";
import { gitPreferences } from "@/core/preferences/git-preferences";
import gitApi from "@/core/services/git.api";
import environmentsApi from "../services/api";
import type { Comparison, EnvironmentDetail, EnvironmentRepository, EnvironmentRow } from "../types/environments.types";
import {
  profileOf,
  updateProfile,
  saveProductionBranch,
  type ProjectProfile,
  readProjectProfiles,
  writeProjectProfiles,
  type ProjectProfiles,
} from "../utils/project-profiles";
import { runLimited } from "../utils/run-limited";

const storageKey = "forktail.projectProfiles";
const parallelReads = 4;
const emptyRow: EnvironmentRow = { status: null, loading: true, error: null, fetchError: null };

function loadProfiles(): ProjectProfiles {
  try {
    return readProjectProfiles(localStorage.getItem(storageKey));
  } catch {
    return {};
  }
}

export function useEnvironmentBoard({
  repositories,
  busyPaths,
  onOperation,
  onRefreshPath,
}: {
  repositories: EnvironmentRepository[];
  busyPaths: Set<string>;
  onOperation: (path: string, busy: boolean) => void;
  onRefreshPath: (path: string) => void;
}) {
  const [rows, setRows] = useState<Record<string, EnvironmentRow>>({});
  const [detail, setDetail] = useState<EnvironmentDetail | null>(null);
  const [fetching, setFetching] = useState(false);
  const [saved, setSaved] = useState(loadProfiles);
  const profiles = useRef(saved);
  const [saveError, setSaveError] = useState<string | null>(null);
  const reads = useRef(new Map<string, number>());
  const detailRead = useRef(0);

  const patch = useCallback(
    (path: string, values: Partial<EnvironmentRow>) =>
      setRows((current) => ({ ...current, [path]: { ...(current[path] ?? emptyRow), ...values } })),
    [],
  );
  const load = useCallback(
    async (path: string) => {
      const read = (reads.current.get(path) ?? 0) + 1;
      reads.current.set(path, read);
      setDetail((current) => (current?.path === path ? null : current));
      patch(path, { loading: true });
      try {
        const status = await environmentsApi.status({ path, profile: profileOf(profiles.current, path) });
        if (reads.current.get(path) === read) patch(path, { status, loading: false, error: null });
      } catch (cause) {
        if (reads.current.get(path) === read) patch(path, { loading: false, error: String(cause) });
      }
    },
    [patch],
  );

  const paths = repositories.map((repository) => repository.path).join("\n");
  useEffect(() => {
    void runLimited(paths.split("\n").filter(Boolean), parallelReads, load);
  }, [paths, load]);

  async function fetchAll() {
    if (fetching) return;
    setFetching(true);
    const free = repositories.map((repository) => repository.path).filter((path) => !busyPaths.has(path));
    await runLimited(free, parallelReads, async (path) => {
      onOperation(path, true);
      let fetchError: string | null = null;
      try {
        await gitApi.fetch({
          path,
          remote: profileOf(profiles.current, path)?.remote ?? null,
          prune: gitPreferences().autoPrune,
        });
      } catch (cause) {
        fetchError = String(cause);
      } finally {
        onOperation(path, false);
        onRefreshPath(path);
      }
      patch(path, { fetchError });
      await load(path);
    });
    setFetching(false);
  }

  function saveProfile(path: string, value: ProjectProfile | null) {
    try {
      const next = updateProfile(readProjectProfiles(localStorage.getItem(storageKey)), path, value);
      localStorage.setItem(storageKey, writeProjectProfiles(next));
      profiles.current = next;
      setSaved(next);
      setSaveError(null);
      patch(path, { fetchError: null, status: null });
      void load(path);
      return true;
    } catch {
      setSaveError(path);
      return false;
    }
  }

  function chooseProduction(path: string, branch: string) {
    saveProfile(path, saveProductionBranch(profiles.current, path, branch)[path]);
  }

  async function toggleDetail(path: string, comparison: Comparison) {
    const read = ++detailRead.current;
    if (detail?.path === path && detail.comparison === comparison) {
      setDetail(null);
      return;
    }
    const opened = { path, comparison, commits: null, error: null };
    setDetail(opened);
    try {
      const commits = await environmentsApi.commits({
        path,
        comparison,
        profile: profileOf(profiles.current, path),
      });
      if (detailRead.current === read) setDetail((current) => current && { ...opened, commits });
    } catch (cause) {
      if (detailRead.current === read) setDetail((current) => current && { ...opened, error: String(cause) });
    }
  }

  return { rows, detail, saved, saveProfile, saveError, fetching, load, fetchAll, chooseProduction, toggleDetail };
}
