import { useEffect } from "react";
import gitApi from "@/core/services/git.api";
import pipelinesApi from "../services/api";
import { isTauri } from "@/libs/tauri/tauri-core";
import {
  accountPushPipelines,
  type GitLabConnection,
  gitLabError,
  gitlabNotificationPreferences,
  type GitLabRemote,
  type PipelinePage,
} from "@/core/gitlab/gitlab";
import { useGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { watchDiscovered } from "../services/gitlab-notifications";

// Discover pushes from any client without installing Git hooks or reading shell history.
export function useExternalPushDiscovery(path: string) {
  const prefs = useGitLabPreferences();
  const enabled = gitlabNotificationPreferences(prefs).autoWatch && prefs.connections.length > 0;
  const accounts = JSON.stringify(prefs.connections);
  const bindings = JSON.stringify(prefs.repositories[path]?.bindings ?? {});
  useEffect(() => {
    if (!enabled || !isTauri()) return;
    const connections: GitLabConnection[] = JSON.parse(accounts);
    const mapping: Record<string, string> = JSON.parse(bindings);
    const instances = connections.map((account) => account.instance);
    const started = Date.now();
    const cursors = new Map<string, number>();
    const retryAt = new Map<string, number>();
    let stopped = false;
    let timer: number;
    let remotes: GitLabRemote[] = [];
    let refreshAt = 0;

    async function check() {
      try {
        if (Date.now() >= refreshAt) {
          remotes = await gitApi.gitlabRemotes({ path, instances });
          refreshAt = Date.now() + 300000;
        }
        const checked = new Set<string>();
        for (const remote of remotes) {
          if (stopped) return;
          const instance = mapping[remote.name] ?? remote.instance;
          const username = connections.find((account) => account.instance === instance)?.username;
          if (!instance || !username || Date.now() < (retryAt.get(instance) ?? 0)) continue;
          const project = JSON.stringify([instance, remote.project]);
          if (checked.has(project)) continue;
          checked.add(project);
          const target = { path, remote: remote.name, instance };
          const before = Date.now();
          const since = cursors.get(project) ?? started;
          const discovery = { username, createdAfter: new Date(since).toISOString() };
          try {
            let pageNumber: number | null = 1;
            do {
              const page: PipelinePage = await pipelinesApi.gitlabPipelines({
                target,
                pageNumber,
                reference: "",
                status: "",
                discovery,
              });
              if (stopped) return;
              watchDiscovered(target, remote.project, accountPushPipelines(page.items, username, since));
              const last = page.items[page.items.length - 1];
              pageNumber =
                last && Date.parse(last.created_at) >= since && page.nextPage && page.nextPage > pageNumber
                  ? page.nextPage
                  : null;
            } while (pageNumber !== null);
            // Overlap requests to catch pipelines indexed after their creation time.
            cursors.set(project, Math.max(started, before - 10000));
          } catch (cause) {
            const error = gitLabError(cause);
            if (error.retryAfter) retryAt.set(instance, Date.now() + error.retryAfter * 1000);
            if (["unauthorized", "glab_missing"].includes(error.code)) retryAt.set(instance, Date.now() + 300000);
          }
        }
      } catch {
        // The repository may be temporarily unavailable.
      } finally {
        if (!stopped) timer = window.setTimeout(check, 30000);
      }
    }

    timer = window.setTimeout(check, 30000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [path, enabled, accounts, bindings]);
}
