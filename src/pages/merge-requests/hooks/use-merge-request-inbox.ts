import { useCallback, useRef, useState } from "react";
import { pollDelay } from "@/core/gitlab/gitlab";
import { readHostRemotes, useHostPreferences } from "@/core/hosting/accounts";
import { hostError } from "@/core/hosting/hosting";
import { hostTargetOf } from "@/core/hosting/remotes";
import { readSavedSelection } from "@/core/hosting/selection";
import { wordingOf } from "@/core/hosting/wording";
import { projectUrl } from "@/core/links/web-url";
import { perHost } from "@/core/utils/per-host";
import { runLimited } from "@/core/utils/run-limited";
import { useActiveRefresh } from "@/core/utils/use-active-refresh";
import mergeRequestsApi from "../services/api";
import type { InboxProject, InboxRepository } from "../types/merge-requests.types";
import { mergeProjects } from "../utils/inbox";

const parallelReads = 4;

export type MergeRequestInboxState = ReturnType<typeof useMergeRequestInbox>;

export function useMergeRequestInbox({ repositories, open }: { repositories: InboxRepository[]; open: boolean }) {
  const preferences = useHostPreferences();
  const connected = [preferences.gitlab, preferences.github].some(({ connections }) => connections.length > 0);
  const [projects, setProjects] = useState<InboxProject[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const known = useRef<InboxProject[]>([]);
  const runs = useRef(0);
  const repositoriesKey = JSON.stringify(repositories.map(({ path, name }) => ({ path, name })));

  const refresh = useCallback(async () => {
    const run = ++runs.current;
    const show = (next: InboxProject[]) => {
      known.current = next;
      setProjects(next);
    };
    if (!connected) {
      show([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const list: InboxRepository[] = JSON.parse(repositoriesKey);
    const found = new Map<string, InboxProject>();
    await runLimited(list, parallelReads, async ({ path, name }) => {
      const remotes = await readHostRemotes(path, preferences);
      const picked = readSavedSelection(path);
      const { remote, connection, target } = hostTargetOf(path, remotes, preferences, { picked });
      if (remote && connection && target)
        found.set(path, {
          path,
          name,
          clones: [path],
          project: remote.project,
          url: projectUrl(remote, target.instance),
          username: connection.username,
          target,
          requests: null,
          error: null,
        });
    });
    if (runs.current !== run) return;
    show(
      mergeProjects(
        known.current,
        list.flatMap(({ path }) => found.get(path) ?? []),
      ),
    );
    await runLimited(known.current, parallelReads, async ({ path, target }) => {
      if (runs.current !== run) return;
      const result = await perHost(target.instance, () => mergeRequestsApi.inbox({ target })).then(
        (requests) => ({ requests, error: null }),
        (cause) => ({ error: hostError(cause) }),
      );
      if (runs.current === run)
        show(known.current.map((project) => (project.path === path ? { ...project, ...result } : project)));
    });
    if (runs.current !== run) return;
    setUpdatedAt(Date.now());
    setLoading(false);
  }, [connected, preferences, repositoriesKey]);

  useActiveRefresh(refresh, open, pollDelay(false));

  return { connected, wording: wordingOf(preferences), projects, loading, updatedAt, refresh };
}
