import { useRef, useState } from "react";
import type { ProjectProfile } from "@/core/environments/project-profiles";
import { gitLabError, gitLabTargetOf, type GitLabError } from "@/core/gitlab/gitlab";
import { useGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import gitApi from "@/core/services/git.api";
import mergeRequestsApi from "../services/api";
import type { ComposeOpen, ComposeStart, Preview } from "../types/compose.types";
import type { MergeRequest } from "../types/merge-requests.types";
import { composeBlock, describeCommits, isPickedPair, suggestTarget, suggestTitle } from "../utils/compose";
import { useLoaded } from "@/core/utils/use-loaded";

type Phase = "idle" | "sending" | "unknown" | "created";
type Seen = { pair: string; preview: Preview; at: number };

export type ComposerState = ReturnType<typeof useComposer>;

export function useComposer({
  path,
  start,
  profile,
  onCreated,
}: {
  path: string;
  start: ComposeStart;
  profile: ProjectProfile | null;
  onCreated: (created: ComposeOpen) => void;
}) {
  const preferences = useGitLabPreferences();
  const instances = preferences.connections.map(({ instance }) => instance);
  const [remoteName, setRemoteName] = useState(start.remote ?? profile?.remote ?? null);
  const [attempt, setAttempt] = useState(0);
  const [setup, setSetup] = useState(0);
  const [chosen, setChosen] = useState<{ source?: string; target?: string }>({});
  const [title, setTitle] = useState<string | null>(null);
  const [description, setDescription] = useState<string | null>(null);
  const [writtenFor, setWrittenFor] = useState<string | null>(null);
  const [draft, setDraft] = useState(false);
  const [useServer, setUseServer] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState<GitLabError | null>(null);
  const [found, setFound] = useState<MergeRequest[] | null>(null);
  const [notice, setNotice] = useState<"stale" | "notCreated" | null>(null);
  const sending = useRef(false);
  const seen = useRef<Seen | null>(null);

  const remotes = useLoaded(JSON.stringify([path, instances, setup]), () => gitApi.gitlabRemotes({ path, instances }));
  const { remote, target } = gitLabTargetOf(path, remotes?.value ?? [], preferences, remoteName);
  const place = target && JSON.stringify([path, target.remote, target.instance]);
  const branches = useLoaded(place && JSON.stringify([place, setup]), () =>
    mergeRequestsApi.branches({ target: target! }),
  );
  const asksLocal = !!start.local || (!start.source && !start.promotion);
  const checkedOut = useLoaded(target && asksLocal ? JSON.stringify([place, start.source]) : null, () =>
    mergeRequestsApi.localBranch({
      path,
      remote: target!.remote,
      branch: start.source ?? null,
      remoteSha: null,
    }),
  );
  const source =
    chosen.source ?? (asksLocal ? (checkedOut?.value?.remoteBranch ?? start.source) : start.source) ?? null;
  const suggested = source && branches?.value ? suggestTarget(profile, branches.value, source) : null;
  const targetBranch = chosen.target ?? start.target ?? suggested?.branch ?? null;
  const confirmTarget = !chosen.target && !start.target && !!suggested?.confirm;
  const comparable =
    !!source && !!targetBranch && source !== targetBranch && !isPickedPair(profile, source, targetBranch);
  const resolving =
    !remotes || (!!target && ((!branches && !comparable) || (asksLocal && !checkedOut && !chosen.source)));

  const pair = JSON.stringify([place, source, targetBranch]);
  const loaded = useLoaded(target && comparable && !resolving ? JSON.stringify([pair, attempt]) : null, async () => ({
    preview: await mergeRequestsApi.prepare({ target: target!, sourceBranch: source!, targetBranch: targetBranch! }),
    at: Date.now(),
  }));
  const preview = loaded?.value?.preview ?? null;
  if (loaded?.value && seen.current?.preview !== preview) seen.current = { pair, ...loaded.value };
  const known = seen.current?.pair === pair ? seen.current : null;

  const localName = chosen.source || !checkedOut?.value ? source : checkedOut.value.name;
  const sync = useLoaded(
    target && preview && !start.promotion ? JSON.stringify([place, localName, preview.source.sha]) : null,
    () =>
      mergeRequestsApi.localBranch({
        path,
        remote: target!.remote,
        branch: localName,
        remoteSha: preview!.source.sha,
      }),
  );
  const local = sync?.value?.remoteBranch === source ? sync.value : null;

  const commits = known?.preview.comparison?.commits ?? [];
  const suggestedTitle = source && targetBranch ? suggestTitle(source, targetBranch, commits, profile) : "";
  const suggestedDescription = commits.length ? describeCommits(commits) : "";
  const shownTitle = title ?? suggestedTitle;
  const shownDescription = description ?? suggestedDescription;
  const summaryOutdated =
    description !== null && writtenFor !== null && !!known && writtenFor !== summaryKey(known.preview);

  const loadError = remotes?.error || branches?.error || loaded?.error;
  const error = loadError ? gitLabError(loadError) : null;
  const existing = found ?? preview?.existing ?? [];
  const block = composeBlock({
    source,
    target: targetBranch,
    profile,
    preview,
    local,
    useServer,
    title: shownTitle,
  });
  const waitsForSync = !!preview && !start.promotion && !sync;
  const locked = phase !== "idle";
  const canCreate = !!target && !resolving && !error && !block && !existing.length && !locked && !waitsForSync;

  function forgetResult() {
    setFailure(null);
    setFound(null);
    setNotice(null);
    setUseServer(false);
  }
  function recheck() {
    setFailure(null);
    setFound(null);
    if (remotes?.error || branches?.error || error?.code.endsWith("_missing")) setSetup((current) => current + 1);
    setAttempt((current) => current + 1);
  }
  async function create() {
    if (sending.current || !canCreate || !preview || !target) return;
    sending.current = true;
    setPhase("sending");
    setFailure(null);
    setNotice(null);
    const reviewed = preview;
    const next = await mergeRequestsApi
      .create({
        target,
        request: {
          sourceBranch: reviewed.source.name,
          targetBranch: reviewed.target.name,
          sourceSha: reviewed.source.sha,
          targetSha: reviewed.target.sha,
          title: shownTitle.trim(),
          description: shownDescription,
          draft,
        },
      })
      .catch((cause) => gitLabError(cause));
    sending.current = false;
    if ("code" in next) {
      setPhase(next.code === "internal" ? "unknown" : "idle");
      if (next.code !== "internal") setFailure(next);
      return;
    }
    if (next.state === "created") {
      setPhase("created");
      onCreated({
        target,
        project: reviewed.project.path_with_namespace,
        request: next.request,
        sha: reviewed.source.sha,
      });
      return;
    }
    setPhase(next.state === "unknown" ? "unknown" : "idle");
    if (next.state === "existing") setFound(next.requests);
    if (next.state === "stale") {
      setNotice("stale");
      recheck();
    }
  }
  async function checkStatus() {
    if (sending.current || !target || !source) return;
    sending.current = true;
    setFailure(null);
    try {
      const requests = await mergeRequestsApi.openRequestsOf({ target, sourceBranch: source, targetBranch });
      setPhase("idle");
      if (requests.length) setFound(requests);
      else setNotice("notCreated");
    } catch (cause) {
      setFailure(gitLabError(cause));
    } finally {
      sending.current = false;
    }
  }

  return {
    remotes: remotes?.value ?? null,
    remote,
    remoteName,
    target,
    resolving,
    branches: branches?.value ?? null,
    source,
    targetBranch,
    confirmTarget,
    preview,
    checkedAt: known?.at ?? null,
    local,
    title: shownTitle,
    description: shownDescription,
    draft,
    dirty:
      (title !== null && title !== suggestedTitle) || (description !== null && description !== suggestedDescription),
    summaryOutdated,
    error,
    failure,
    existing,
    notice,
    block,
    phase,
    canCreate,
    chooseRemote: (name: string) => {
      setRemoteName(name);
      setChosen({});
      forgetResult();
    },
    chooseSource: (name: string) => {
      setChosen((current) => ({ ...current, source: name }));
      forgetResult();
    },
    chooseTarget: (name: string) => {
      setChosen((current) => ({ ...current, target: name }));
      forgetResult();
    },
    writeTitle: setTitle,
    writeDescription: (text: string) => {
      setDescription(text);
      if (known) setWrittenFor((current) => current ?? summaryKey(known.preview));
    },
    rewriteDescription: () => {
      setDescription(null);
      setWrittenFor(null);
    },
    setDraft,
    acceptServer: () => setUseServer(true),
    recheck,
    create,
    checkStatus,
  };
}

const summaryKey = ({ source, target }: Preview) => JSON.stringify([source.name, target.name, source.sha]);
