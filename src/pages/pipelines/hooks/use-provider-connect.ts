import { type Dispatch, type RefObject, type SetStateAction, useEffect, useRef, useState } from "react";
import type { PipelineProvider, UnifiedRemote } from "../components/PipelineShared";
import { gitLabError, normalizeInstance } from "@/core/gitlab/gitlab";
import pipelinesApi from "../services/api";
import { updateGitHubPreferences } from "../utils/github-preferences";
import { updateGitLabPreferences } from "@/core/gitlab/gitlab-preferences";
import { saveSelection } from "../utils/pipeline-selection";
import { gitHubError } from "../utils/github";

export function useProviderConnect({
  detectedProvider,
  activeRemote,
  primaryRawRemote,
  repositoryPath,
  setPickedRemote,
  mounted,
  visible,
  remotesLoaded,
  connected,
  ghConnected,
  focused,
}: {
  detectedProvider: PipelineProvider | null;
  activeRemote: UnifiedRemote | undefined;
  primaryRawRemote: { name: string; host: string; project: string };
  repositoryPath: string;
  setPickedRemote: Dispatch<SetStateAction<{ provider: PipelineProvider; remote: string } | null>>;
  mounted: RefObject<boolean>;
  visible: boolean;
  remotesLoaded: boolean;
  connected: boolean;
  ghConnected: boolean;
  focused: boolean;
}) {
  const [connectProvider, setConnectProvider] = useState<PipelineProvider>("github");
  const [connectProviderTouched, setConnectProviderTouched] = useState(false);
  const [connectUrl, setConnectUrl] = useState("https://github.com");
  const [connectUrlTouched, setConnectUrlTouched] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const autoCheckedKey = useRef("");
  useEffect(() => {
    if (!connectProviderTouched && detectedProvider) setConnectProvider(detectedProvider);
  }, [detectedProvider, connectProviderTouched]);
  useEffect(() => {
    if (connectUrlTouched) return;
    if (activeRemote && activeRemote.provider === connectProvider) {
      setConnectUrl(activeRemote.instance.replace(/\/+$/, ""));
    } else if (!activeRemote && primaryRawRemote?.host) {
      setConnectUrl(`https://${primaryRawRemote.host}`);
    } else {
      setConnectUrl(connectProvider === "github" ? "https://github.com" : "https://gitlab.com");
    }
  }, [activeRemote?.instance, activeRemote?.provider, connectProvider, connectUrlTouched, primaryRawRemote?.host]);
  const connectLoginCommand = (() => {
    try {
      const url = new URL(normalizeInstance(connectUrl));
      if (connectProvider === "github") return `gh auth login --hostname '${url.hostname}' --web`;
      return `glab auth login --hostname '${url.hostname}' --web${url.port ? ` --api-host '${url.host}' --api-protocol https` : ""}`;
    } catch {
      return "";
    }
  })();

  function switchConnectProvider(next: PipelineProvider) {
    setConnectProviderTouched(true);
    setConnectProvider(next);
    setConnectError(null);
    if (activeRemote && activeRemote.provider === next) {
      setConnectUrl(activeRemote.instance.replace(/\/+$/, ""));
      setConnectUrlTouched(false);
    } else if (!activeRemote && primaryRawRemote?.host && !connectUrlTouched) {
      setConnectUrl(`https://${primaryRawRemote.host}`);
    } else if (!connectUrlTouched) {
      setConnectUrl(next === "github" ? "https://github.com" : "https://gitlab.com");
    }
  }

  async function quickConnect(silent = false) {
    if (connectBusy) return;
    let normalized: string;
    try {
      normalized = normalizeInstance(connectUrl);
    } catch {
      if (!silent) setConnectError(`${connectProvider}.error.invalid_instance`);
      return;
    }
    setConnectBusy(true);
    if (!silent) setConnectError(null);
    try {
      const remoteToBind =
        !activeRemote && primaryRawRemote
          ? primaryRawRemote.name
          : activeRemote && activeRemote.provider === connectProvider
            ? activeRemote.name
            : null;
      if (connectProvider === "github") {
        const user = await pipelinesApi.githubConnection({ instance: normalized });
        updateGitHubPreferences((value) => {
          const prevRepo = value.repositories[repositoryPath];
          const shouldBind = Boolean(remoteToBind && (!activeRemote || activeRemote.instance !== normalized));
          const nextRepo =
            shouldBind && remoteToBind
              ? { remote: remoteToBind, bindings: { ...prevRepo?.bindings, [remoteToBind]: normalized } }
              : prevRepo;
          return {
            ...value,
            connections: [
              ...value.connections.filter((c) => c.instance !== normalized),
              { instance: normalized, ...user },
            ],
            repositories: nextRepo ? { ...value.repositories, [repositoryPath]: nextRepo } : value.repositories,
          };
        });
      } else {
        const user = await pipelinesApi.gitlabConnection({ instance: normalized });
        updateGitLabPreferences((value) => {
          const prevRepo = value.repositories[repositoryPath];
          const shouldBind = Boolean(remoteToBind && (!activeRemote || activeRemote.instance !== normalized));
          const nextRepo =
            shouldBind && remoteToBind
              ? { remote: remoteToBind, bindings: { ...prevRepo?.bindings, [remoteToBind]: normalized } }
              : prevRepo;
          return {
            ...value,
            connections: [
              ...value.connections.filter((c) => c.instance !== normalized),
              { instance: normalized, ...user },
            ],
            repositories: nextRepo ? { ...value.repositories, [repositoryPath]: nextRepo } : value.repositories,
          };
        });
      }
      if (remoteToBind) {
        setPickedRemote({ provider: connectProvider, remote: remoteToBind });
        saveSelection(repositoryPath, connectProvider, remoteToBind);
      }
    } catch (cause) {
      if (!mounted.current || silent) return;
      const code = connectProvider === "github" ? gitHubError(cause).code : gitLabError(cause).code;
      setConnectError(`${connectProvider}.error.${code}`);
    } finally {
      if (mounted.current) setConnectBusy(false);
    }
  }

  // Silently re-check CLI auth once on first open for a recognized remote, and whenever the window regains focus.
  const onboardingVisible = visible && remotesLoaded && (!activeRemote || (!connected && !ghConnected));
  useEffect(() => {
    if (!onboardingVisible || !focused || connectBusy) return;
    if (!activeRemote) return;
    const key = `${repositoryPath}|${connectProvider}|${connectUrl}`;
    if (autoCheckedKey.current === key) return;
    autoCheckedKey.current = key;
    void quickConnect(true);
  }, [onboardingVisible, focused, activeRemote?.instance, connectProvider, connectUrl, repositoryPath]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!onboardingVisible) return;
    const onFocus = () => {
      autoCheckedKey.current = "";
      void quickConnect(true);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [onboardingVisible, connectProvider, connectUrl, repositoryPath, activeRemote?.name, activeRemote?.instance]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    connectProvider,
    setConnectProviderTouched,
    connectUrl,
    setConnectUrl,
    setConnectUrlTouched,
    connectBusy,
    connectError,
    setConnectError,
    connectLoginCommand,
    switchConnectProvider,
    quickConnect,
  };
}
