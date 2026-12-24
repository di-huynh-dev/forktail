import { useCallback, type ReactNode } from "react";
import { catalogs, I18nScope } from "@/core/i18n/i18n";
import type { HostProvider } from "./hosting";
import type { HostPreferences, NamedRemote } from "./remotes";

export type HostWording = HostProvider | "both";

export function wordingKey(wording: HostWording, key: string): string {
  if (wording === "gitlab") return key;
  const renamed =
    wording === "both"
      ? key.replace(/^mergeRequests\./, "reviewRequests.")
      : key
          .replace(/^mergeRequests\./, "pullRequests.")
          .replace(/^gitlab\.error\./, "github.error.")
          .replace(/^pipelines\.openInGitlab$/, "pipelines.openInGithub");
  return renamed in catalogs.en ? renamed : key;
}

export function wordingOf({ gitlab, github }: HostPreferences): HostWording {
  const onGitLab = gitlab.connections.length > 0;
  const onGitHub = github.connections.length > 0;
  if (onGitLab === onGitHub) return "both";
  return onGitLab ? "gitlab" : "github";
}

const providers = ["gitlab", "github"] as const;

export function wordingOfRemotes(remotes: Pick<NamedRemote, "provider" | "instance" | "host">[]): HostWording {
  const known = remotes.flatMap(({ provider, instance, host }) =>
    instance ? [provider] : providers.filter((name) => host.includes(name)),
  );
  const [only, ...others] = new Set(known);
  return only && !others.length ? only : "both";
}

export function HostScope({ wording, children }: { wording: HostWording; children: ReactNode }) {
  const rename = useCallback((key: string) => wordingKey(wording, key), [wording]);
  return <I18nScope rename={rename}>{children}</I18nScope>;
}
