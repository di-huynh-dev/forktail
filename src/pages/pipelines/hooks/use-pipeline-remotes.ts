import { useEffect, useState } from "react";
import type { PipelineProvider, UnifiedRemote } from "../components/PipelineShared";
import { readSavedSelection } from "../utils/pipeline-selection";
import { gitLabError, type GitLabError, type GitLabPreferences, type GitLabRemote } from "@/core/gitlab/gitlab";
import type { GitHubPreferences, GitHubRemote } from "../utils/github";
import gitApi from "@/core/services/git.api";
import pipelinesApi from "../services/api";
import type { PipelineJumpTarget } from "../types/pipelines.types";

export function usePipelineRemotes({
  preferences,
  repositoryPath,
  ghPreferences,
  visible,
  refreshRevision,
  jumpTarget,
}: {
  preferences: GitLabPreferences;
  repositoryPath: string;
  ghPreferences: GitHubPreferences;
  visible: boolean;
  refreshRevision: number;
  jumpTarget: PipelineJumpTarget | null;
}) {
  const saved = preferences.repositories[repositoryPath];
  const savedGh = ghPreferences.repositories[repositoryPath];
  const [pickedRemote, setPickedRemote] = useState<{ provider: PipelineProvider; remote: string } | null>(() =>
    readSavedSelection(repositoryPath),
  );
  const [remotes, setRemotes] = useState<GitLabRemote[] | null>(null);
  const [ghRemotes, setGhRemotes] = useState<GitHubRemote[] | null>(null);
  const [discoveryError, setDiscoveryError] = useState<GitLabError | null>(null);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [mappingRemote, setMappingRemote] = useState("");
  const [mappingTarget, setMappingTarget] = useState("");
  const instancesKey = JSON.stringify(preferences.connections.map((c) => c.instance));
  const ghInstancesKey = JSON.stringify(ghPreferences.connections.map((c) => c.instance));
  useEffect(() => {
    if (!visible) return;
    let current = true;
    Promise.allSettled([
      gitApi.gitlabRemotes({ path: repositoryPath, instances: JSON.parse(instancesKey) }),
      pipelinesApi.githubRemotes({ path: repositoryPath, instances: JSON.parse(ghInstancesKey) }),
    ]).then(([glRes, ghRes]) => {
      if (!current) return;
      if (glRes.status === "fulfilled") setRemotes(glRes.value);
      if (ghRes.status === "fulfilled") setGhRemotes(ghRes.value);
      if (glRes.status === "rejected" && ghRes.status === "rejected") {
        setDiscoveryError(gitLabError(glRes.reason));
      } else {
        setDiscoveryError(null);
        if (glRes.status === "rejected") setRemotes([]);
        if (ghRes.status === "rejected") setGhRemotes([]);
      }
    });
    return () => {
      current = false;
    };
  }, [repositoryPath, visible, instancesKey, ghInstancesKey, refreshRevision]);

  const remotesLoaded = remotes !== null && ghRemotes !== null;
  const unifiedRemotes: UnifiedRemote[] = [];
  for (const r of ghRemotes ?? []) {
    const inst = savedGh?.bindings[r.name] ?? r.instance;
    if (inst)
      unifiedRemotes.push({ provider: "github", name: r.name, host: r.host, project: r.project, instance: inst });
  }
  for (const r of remotes ?? []) {
    const inst = saved?.bindings[r.name] ?? r.instance;
    if (inst && !unifiedRemotes.some((u) => u.name === r.name && u.provider === "gitlab")) {
      unifiedRemotes.push({ provider: "gitlab", name: r.name, host: r.host, project: r.project, instance: inst });
    }
  }
  const allRawRemotes = (() => {
    const map = new Map<string, { name: string; host: string; project: string }>();
    for (const r of remotes ?? []) map.set(r.name, { name: r.name, host: r.host, project: r.project });
    for (const r of ghRemotes ?? [])
      if (!map.has(r.name)) map.set(r.name, { name: r.name, host: r.host, project: r.project });
    return [...map.values()];
  })();

  const activeRemote: UnifiedRemote | undefined = (() => {
    if (jumpTarget) {
      const glOrigin =
        unifiedRemotes.find((u) => u.provider === "gitlab" && u.name === (saved?.remote ?? "origin")) ??
        unifiedRemotes.find((u) => u.provider === "gitlab");
      if (glOrigin) return glOrigin;
    }
    if (pickedRemote) {
      const exact = unifiedRemotes.find((u) => u.provider === pickedRemote.provider && u.name === pickedRemote.remote);
      if (exact) return exact;
    }
    if (savedGh?.remote) {
      const match = unifiedRemotes.find((u) => u.provider === "github" && u.name === savedGh.remote);
      if (match) return match;
    }
    if (saved?.remote) {
      const match = unifiedRemotes.find((u) => u.provider === "gitlab" && u.name === saved.remote);
      if (match) return match;
    }
    const origin = unifiedRemotes.find((u) => u.name === "origin");
    if (origin) return origin;
    return unifiedRemotes.length === 1 ? unifiedRemotes[0] : undefined;
  })();

  const isGitHubActive = activeRemote?.provider === "github";
  const isGitLabActive = activeRemote?.provider === "gitlab";
  const remote = isGitLabActive ? activeRemote : undefined;
  const instance = activeRemote?.instance ?? null;
  const connected = isGitLabActive && !!instance && preferences.connections.some((c) => c.instance === instance);
  const ghConnected = isGitHubActive && !!instance && ghPreferences.connections.some((c) => c.instance === instance);
  const targetKey = remote && instance ? JSON.stringify({ path: repositoryPath, remote: remote.name, instance }) : "";
  const primaryRawRemote = allRawRemotes.find((r) => r.name === "origin") ?? allRawRemotes[0] ?? null;
  const detectedProvider = activeRemote?.provider ?? null;
  return {
    saved,
    savedGh,
    setPickedRemote,
    discoveryError,
    mappingOpen,
    setMappingOpen,
    mappingRemote,
    setMappingRemote,
    mappingTarget,
    setMappingTarget,
    remotesLoaded,
    unifiedRemotes,
    allRawRemotes,
    activeRemote,
    isGitHubActive,
    remote,
    instance,
    connected,
    ghConnected,
    targetKey,
    primaryRawRemote,
    detectedProvider,
  };
}
