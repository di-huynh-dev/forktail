import gitApi from "@/core/services/git.api";
import pipelinesApi from "./api";
import {
  gitLabError,
  gitlabNotificationPreferences,
  pipelinesForPush,
  type PipelinePage,
  type PushedRefs,
} from "@/core/gitlab/gitlab";
import { getGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { watchDiscovered } from "./gitlab-notifications";

export async function watchPushedPipelines(push: PushedRefs) {
  const prefs = getGitLabPreferences();
  const instances = prefs.connections.map((connection) => connection.instance);
  const refs = Object.keys(push.refs);
  if (!refs.length || !instances.length || !gitlabNotificationPreferences(prefs).autoWatch) return;
  const remotes = await gitApi.gitlabRemotes({ path: push.path, instances });
  const remote = remotes.find((item) => item.name === push.remote);
  const instance = prefs.repositories[push.path]?.bindings[push.remote] ?? remote?.instance;
  if (!remote || !instance || !instances.includes(instance)) return;
  const target = { path: push.path, remote: push.remote, instance };
  const enabled = () => {
    const current = getGitLabPreferences();
    return (
      gitlabNotificationPreferences(current).autoWatch &&
      current.connections.some((connection) => connection.instance === instance)
    );
  };

  // GitLab creates pipelines asynchronously. Keep retries bounded even when CI is skipped.
  const pending = new Set(refs);
  for (const delay of [1000, 3000, 6000, 12000, 20000, 30000]) {
    await new Promise((resolve) => window.setTimeout(resolve, delay));
    if (!enabled()) return;
    try {
      let pageNumber: number | null = 1;
      while (pageNumber !== null && enabled()) {
        const page: PipelinePage = await pipelinesApi.gitlabPipelines({
          target,
          pageNumber,
          reference: refs.length === 1 ? refs[0] : "",
          status: "",
        });
        if (!enabled()) return;
        const matches = pipelinesForPush(page.items, push);
        for (const item of matches) pending.delete(item.ref);
        watchDiscovered(target, remote.project, matches);
        // Only page through recent launches when a bulk push can span multiple pages.
        const last = page.items[page.items.length - 1];
        pageNumber =
          pending.size &&
          refs.length > 1 &&
          last &&
          Date.parse(last.created_at) >= push.startedAt - 1000 &&
          page.nextPage &&
          page.nextPage > pageNumber
            ? page.nextPage
            : null;
      }
      if (!pending.size) return;
    } catch (cause) {
      const error = gitLabError(cause);
      if (error.retryAfter || ["unauthorized", "forbidden", "not_found", "glab_missing"].includes(error.code)) return;
    }
  }
}
