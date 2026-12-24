import { useState } from "react";
import { settleToast, showToast, type Toast } from "@/core/components/feedback/Toasts";
import { profileOf, stageOf, type ProjectProfiles } from "@/core/environments/project-profiles";
import { getHostPreferences, readHostRemotes } from "@/core/hosting/accounts";
import type { HostTarget } from "@/core/hosting/hosting";
import { readSavedSelection } from "@/core/hosting/selection";
import { wordingKey, type HostWording } from "@/core/hosting/wording";
import { useI18n } from "@/core/i18n/i18n";
import { openLink } from "@/core/links/open-link";
import { gitPreferences } from "@/core/preferences/git-preferences";
import type { MergeRequestInboxState } from "@/pages/merge-requests/hooks/use-merge-request-inbox";
import mergeRequestsApi from "@/pages/merge-requests/services/api";
import type { ComposeOpen, ComposeStart } from "@/pages/merge-requests/types/compose.types";
import type { MergeRequest, SelectedRequest } from "@/pages/merge-requests/types/merge-requests.types";
import { opensInApp } from "@/pages/merge-requests/utils/compose";
import { fromFork } from "@/pages/merge-requests/utils/merge";
import { nextAfterPush, pushPlace, type ServerPlace } from "@/pages/merge-requests/utils/pushed";

export type BranchPush = { text: string; remote: string; branch: string; changed: boolean };
export type PushedChoice = { place: ServerPlace; branch: string; requests: MergeRequest[] };

async function placeOf(path: string, push: { remote: string; branch: string }) {
  const preferences = getHostPreferences();
  const remotes = await readHostRemotes(path, preferences);
  return pushPlace(path, remotes, preferences, push, readSavedSelection(path));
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
  inbox: Pick<MergeRequestInboxState, "projects" | "refresh">;
  profiles: ProjectProfiles;
  onShow: (selected: SelectedRequest) => void;
  onOpenUrl: (url: string, target: HostTarget) => void;
  onConnect: (wording: HostWording) => void;
}) {
  const { t } = useI18n();
  const [choice, setChoice] = useState<PushedChoice | null>(null);
  const onServer = (target: HostTarget, url: string) => ({
    label: wordingKey(target.provider, "pipelines.openInGitlab"),
    run: () => onOpenUrl(url, target),
  });
  const open = (opened: ComposeOpen, text?: string) => {
    const { target, request, sha } = opened;
    const shown = inbox.projects ? opensInApp(inbox.projects, opened) : !!opened.main;
    setComposing(null);
    if (shown) onShow({ path: target.path, iid: request.iid, sha: sha ?? undefined, url: request.web_url });
    else if (!text) onOpenUrl(request.web_url, target);
    if (text) showToast({ text, action: shown ? undefined : onServer(target, request.web_url) });
  };
  const openPushed = ({ target, project, main }: ServerPlace, request: MergeRequest) => {
    setChoice(null);
    if (fromFork(request)) onOpenUrl(request.web_url, target);
    else open({ target, project, request, sha: null, main });
  };

  async function suggestion(
    path: string,
    { text, remote, branch }: BranchPush,
  ): Promise<Partial<Pick<Toast, "text" | "action">>> {
    const place = await placeOf(path, { remote, branch }).catch(() => null);
    const environment = !!stageOf(profileOf(profiles, path), branch);
    const action = (label: string, run: () => void) => ({ action: { label, run } });
    if (!place) return {};
    if (place.kind === "connect") return environment ? {} : action("links.connect", () => onConnect("gitlab"));
    if (place.kind === "github")
      return environment
        ? {}
        : action("mergeRequests.pushed.github", () =>
            openLink({ provider: "github", url: place.url, instance: "https://github.com/" }),
          );
    const { target } = place;
    const worded = (key: string) => wordingKey(target.provider, key);
    const found = await mergeRequestsApi.pushedBranch({ target, sourceBranch: branch }).catch(() => null);
    const next = nextAfterPush(place, found, branch, environment);
    if (next.kind === "view") {
      const { iid, target_branch } = next.request;
      return action(t(worded("mergeRequests.pushed.view"), { iid, target: target_branch }), () =>
        openPushed(place, next.request),
      );
    }
    if (next.kind === "choose")
      return action(worded("mergeRequests.pushed.choose"), () => setChoice({ place, branch, requests: next.requests }));
    if (next.kind === "create")
      return action(worded("mergeRequests.compose.fromPush"), () => setComposing({ path, remote, source: branch }));
    if (next.kind === "web")
      return {
        ...(next.unchecked ? { text: t(worded("mergeRequests.pushed.unchecked"), { text }) } : {}),
        action: onServer(target, next.url),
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
      const key = wordingKey(created.target.provider, "mergeRequests.compose.created");
      open(created, t(key, { iid: created.request.iid }));
      void inbox.refresh();
    },
  };
}
