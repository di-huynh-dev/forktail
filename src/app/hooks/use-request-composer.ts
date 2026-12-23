import { useState } from "react";
import { settleToast, showToast, type Toast } from "@/core/components/feedback/Toasts";
import { profileOf, stageOf, type ProjectProfiles } from "@/core/environments/project-profiles";
import { getGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { useI18n } from "@/core/i18n/i18n";
import { openLink } from "@/core/links/open-link";
import { gitPreferences } from "@/core/preferences/git-preferences";
import gitApi from "@/core/services/git.api";
import type { MergeRequestInboxState } from "@/pages/merge-requests/hooks/use-merge-request-inbox";
import mergeRequestsApi from "@/pages/merge-requests/services/api";
import type { ComposeOpen, ComposeStart } from "@/pages/merge-requests/types/compose.types";
import type { MergeRequest, SelectedRequest } from "@/pages/merge-requests/types/merge-requests.types";
import { opensInApp } from "@/pages/merge-requests/utils/compose";
import { nextAfterPush, pushPlace, type GitLabPlace } from "@/pages/merge-requests/utils/pushed";

export type BranchPush = { text: string; remote: string; branch: string; changed: boolean };
export type PushedChoice = { place: GitLabPlace; branch: string; requests: MergeRequest[] };

async function placeOf(path: string, remote: string, branch: string) {
  const preferences = getGitLabPreferences();
  const instances = preferences.connections.map(({ instance }) => instance);
  const remotes = await gitApi.gitlabRemotes({ path, instances });
  return pushPlace(path, remotes, preferences, remote, branch);
}

export function useRequestComposer({
  setComposing,
  inbox,
  profiles,
  onShow,
  onOpenUrl,
  onConnect,
}: {
  setComposing: (start: ComposeStart | null) => void;
  inbox: MergeRequestInboxState;
  profiles: ProjectProfiles;
  onShow: (selected: SelectedRequest) => void;
  onOpenUrl: (url: string, instance: string) => void;
  onConnect: () => void;
}) {
  const { t } = useI18n();
  const [choice, setChoice] = useState<PushedChoice | null>(null);
  const open = (opened: ComposeOpen, text?: string) => {
    const { target, request, sha } = opened;
    const shown = inbox.projects ? opensInApp(inbox.projects, opened) : !!opened.main;
    setComposing(null);
    if (shown) onShow({ path: target.path, iid: request.iid, sha: sha ?? undefined, url: request.web_url });
    else if (!text) onOpenUrl(request.web_url, target.instance);
    if (text)
      showToast({
        text,
        action: shown
          ? undefined
          : { label: "pipelines.openInGitlab", run: () => onOpenUrl(request.web_url, target.instance) },
      });
  };
  const openPushed = ({ target, project, main }: GitLabPlace, request: MergeRequest) => {
    setChoice(null);
    if (request.source_project_id === request.target_project_id) open({ target, project, request, sha: null, main });
    else onOpenUrl(request.web_url, target.instance);
  };

  async function suggestion(
    path: string,
    { text, remote, branch }: BranchPush,
  ): Promise<Partial<Pick<Toast, "text" | "action">>> {
    const place = await placeOf(path, remote, branch).catch(() => null);
    const environment = !!stageOf(profileOf(profiles, path), branch);
    const action = (label: string, run: () => void) => ({ action: { label, run } });
    if (!place) return {};
    if (place.kind === "connect") return environment ? {} : action("links.connect", onConnect);
    if (place.kind === "github")
      return environment
        ? {}
        : action("mergeRequests.pushed.github", () =>
            openLink({ provider: "github", url: place.url, instance: "https://github.com/" }),
          );
    const found = await mergeRequestsApi.pushedBranch({ target: place.target, sourceBranch: branch }).catch(() => null);
    const next = nextAfterPush(place.url, found, branch, environment);
    if (next.kind === "view") {
      const { iid, target_branch: target } = next.request;
      return action(t("mergeRequests.pushed.view", { iid, target }), () => openPushed(place, next.request));
    }
    if (next.kind === "choose")
      return action("mergeRequests.pushed.choose", () => setChoice({ place, branch, requests: next.requests }));
    if (next.kind === "create")
      return action("mergeRequests.compose.fromPush", () => setComposing({ path, remote, source: branch }));
    if (next.kind === "web")
      return {
        ...(next.unchecked ? { text: t("mergeRequests.pushed.unchecked", { text }) } : {}),
        ...action("pipelines.openInGitlab", () => onOpenUrl(next.url, place.target.instance)),
      };
    return {};
  }

  return {
    open,
    choice,
    openPushed,
    closeChoice: () => setChoice(null),
    async afterPush(path: string, push: BranchPush) {
      const waiting = push.changed && gitPreferences().pushSuggestions;
      const toast = showToast({ text: push.text, waiting });
      if (waiting) settleToast(toast, await suggestion(path, push));
    },
    created: (created: ComposeOpen) => {
      open(created, t("mergeRequests.compose.created", { iid: created.request.iid }));
      void inbox.refresh();
    },
  };
}
