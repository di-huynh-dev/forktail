import repositoriesApi from "@/pages/repositories/services/api";
import { showToast } from "@/core/components/feedback/Toasts";
import {
  deleteRepoGroup,
  followActivePath,
  groupTargetPath,
  saveRepoGroup,
  type RepoGroup,
  type RepoGroups,
} from "@/pages/repositories/utils/repo-groups";
import { activateRepositoryTab, type RepositoryTabsState } from "@/pages/repositories/utils/repository-session";
import type { GroupDialogState } from "@/pages/repositories/types/repositories.types";
import { type Dispatch, type RefObject, type SetStateAction, useEffect, useState } from "react";
import { useI18n } from "@/core/i18n/i18n";

export function useGroupActions({
  busy,
  onWorkspace,
  opening,
  groups,
  session,
  desktop,
  setOpeningBusy,
  setSession,
  setGroups,
  setShowOpen,
  setPath,
  activate,
  openRepository,
  setGroupDialog,
}: {
  busy: boolean;
  onWorkspace: boolean;
  opening: RefObject<boolean>;
  groups: RepoGroups;
  session: RepositoryTabsState;
  desktop: boolean;
  setOpeningBusy: Dispatch<SetStateAction<boolean>>;
  setSession: Dispatch<SetStateAction<RepositoryTabsState>>;
  setGroups: Dispatch<SetStateAction<RepoGroups>>;
  setShowOpen: Dispatch<SetStateAction<boolean>>;
  setPath: Dispatch<SetStateAction<string>>;
  activate: (path: string) => void;
  openRepository: (browse: boolean, requestedPath?: string) => Promise<void>;
  setGroupDialog: Dispatch<SetStateAction<GroupDialogState | null>>;
}) {
  const { language, message, t } = useI18n();
  /** Shows a group's tab bar, opening its repositories that are not open yet; the others stay loaded. */
  async function switchGroup(id: string | null) {
    if (busy || opening.current) return;
    const group = groups.groups.find((entry) => entry.id === id) ?? null;
    let tabsNow = session.tabs;
    const missing = group?.paths.filter((path) => !tabsNow.some((tab) => tab.repository.path === path)) ?? [];
    if (missing.length && desktop) {
      opening.current = true;
      setOpeningBusy(true);
      try {
        const results = await Promise.allSettled(
          missing.map((path) => repositoriesApi.open({ path, defaultPath: null, language })),
        );
        const opened = results.flatMap((result) =>
          result.status === "fulfilled" && result.value ? [result.value] : [],
        );
        const failures = results.flatMap((result, index) =>
          result.status === "rejected" ? [`${missing[index]}: ${message(String(result.reason))}`] : [],
        );
        tabsNow = [
          ...tabsNow,
          ...opened
            .filter((repository) => !tabsNow.some((tab) => tab.repository.path === repository.path))
            .map((repository) => ({ repository, revision: 0 })),
        ];
        setSession((current) =>
          opened.reduce(
            (state, repository) =>
              state.tabs.some((tab) => tab.repository.path === repository.path)
                ? state
                : { ...state, tabs: [...state.tabs, { repository, revision: 0 }] },
            current,
          ),
        );
        if (failures.length)
          showToast({ error: true, title: t("groups.someRepositoriesUnavailable"), text: failures.join("\n") });
      } finally {
        opening.current = false;
        setOpeningBusy(false);
      }
    }
    const next = { ...groups, activeId: group?.id ?? null };
    setGroups(next);
    const target = groupTargetPath(group, next, tabsNow);
    if (target) {
      setSession((current) => activateRepositoryTab(current, target));
      setShowOpen(false);
      setPath(target);
    } else setShowOpen(true);
  }
  function selectGroupRepository(path: string) {
    if (session.tabs.some((tab) => tab.repository.path === path)) activate(path);
    else void openRepository(false, path);
  }
  function saveGroup(value: { id?: string; name: string; paths: string[] }) {
    const next = saveRepoGroup(groups, value);
    setGroupDialog(null);
    if (next === groups) return;
    if (onWorkspace) {
      setGroups(followActivePath({ ...next, activeId: groups.activeId }, session.activePath));
      return;
    }
    setGroups(next);
    // Like picking it in the switcher: its repositories open and its tab bar shows.
    setPendingGroup({ id: value.id ?? next.activeId });
  }
  function deleteGroup(group: RepoGroup) {
    const before = groups;
    setGroups(deleteRepoGroup(groups, group.id));
    showToast({
      text: t("groups.deleted", { name: group.name }),
      action: { label: "common.cancel", run: () => setGroups(before) },
    });
  }
  const [pendingGroup, setPendingGroup] = useState<{ id: string | null } | null>(null);
  useEffect(() => {
    if (pendingGroup) {
      setPendingGroup(null);
      void switchGroup(pendingGroup.id);
    }
  }, [pendingGroup]);
  return { switchGroup, selectGroupRepository, saveGroup, deleteGroup };
}
