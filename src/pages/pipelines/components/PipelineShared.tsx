import { useEffect, useState, type ReactNode } from "react";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { pipelineStatuses, pipelineStatusKey } from "@/core/gitlab/gitlab";
import { openLink } from "@/core/links/open-link";
import { resolveLink } from "@/core/links/web-url";
import { sortTagNames } from "@/core/git/tag-order";
import type { GitRef } from "@/core/types/git.types";

export type PipelineProvider = "github" | "gitlab";

export type UnifiedRemote = {
  provider: PipelineProvider;
  name: string;
  host: string;
  project: string;
  instance: string;
  origin?: string | null;
};

export type PipelineRef = { name: string; tag: boolean };
export const pipelineRefKey = (ref: PipelineRef) => `${ref.tag ? "tag" : "branch"}:${ref.name}`;

// The branches GitLab knows are the GitLab remote's tracking branches; tags have no remote prefix.
export function pipelineRefs(refs: GitRef[], remote: string): PipelineRef[] {
  const prefix = `${remote}/`;
  return [
    ...refs
      .filter((ref) => ref.kind === "remote" && ref.name.startsWith(prefix) && !ref.name.endsWith("/HEAD"))
      .map((ref) => ({ name: ref.name.slice(prefix.length), tag: false })),
    ...sortTagNames(
      refs.filter((ref) => ref.kind === "tag"),
      (ref) => ref.name,
    ).map((ref) => ({ name: ref.name, tag: true })),
  ];
}

export function StatusGlyph({ status, size = 14 }: { status: string; size?: number }) {
  if (status === "running") {
    return (
      <svg
        className="pipeline-status-svg pipeline-spin"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M21 12a9 9 0 1 1-6.22-8.56" />
      </svg>
    );
  }
  if (status === "success") {
    return (
      <svg
        className="pipeline-status-svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (status === "failed") {
    return (
      <svg
        className="pipeline-status-svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m15 9-6 6M9 9l6 6" />
      </svg>
    );
  }
  if (status === "canceled") {
    return (
      <svg
        className="pipeline-status-svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m8.5 8.5 7 7" />
      </svg>
    );
  }
  if (status === "skipped") {
    return (
      <svg
        className="pipeline-status-svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </svg>
    );
  }
  if (status === "manual") {
    return (
      <svg
        className="pipeline-status-svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <polygon points="10 8.5 16 12 10 15.5 10 8.5" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg
      className="pipeline-status-svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function Status({ status, compact = false, size }: { status: string; compact?: boolean; size?: number }) {
  const { t } = useI18n();
  const label = pipelineStatuses.includes(status as (typeof pipelineStatuses)[number])
    ? t(pipelineStatusKey(status))
    : status;
  return (
    <span
      className={compact ? "pipeline-status is-compact" : "pipeline-status is-badge"}
      data-status={status}
      title={compact ? label : undefined}
    >
      <StatusGlyph status={status} size={size ?? (compact ? 14 : 11)} />
      {compact ? <span className="sr-only">{label}</span> : label}
    </span>
  );
}

export function ProviderBadge({ provider }: { provider: PipelineProvider }) {
  return (
    <span
      className="pipeline-provider-badge"
      data-provider={provider}
      title={provider === "github" ? "GitHub Actions" : "GitLab CI"}
    >
      {provider === "github" ? "GitHub" : "GitLab"}
    </span>
  );
}

export function ProviderLink({
  provider,
  url,
  instance,
  project,
  page,
  className,
  children,
}: {
  provider: PipelineProvider;
  url: string | null;
  instance: string;
  project?: string | null;
  page?: string;
  className?: string;
  children: ReactNode;
}) {
  const address = { url, instance, project, page };
  return (
    <button
      type="button"
      className={className ? `gitlab-link ${className}` : "gitlab-link"}
      title={resolveLink(address).url ?? undefined}
      onClick={() => openLink({ provider, ...address })}
    >
      {children}
      <Icon name="square-arrow-out-up-right" size={11} />
    </button>
  );
}

export function useWindowFocus() {
  const [focused, setFocused] = useState(() => document.visibilityState !== "hidden" && document.hasFocus());
  useEffect(() => {
    const changed = () => setFocused(document.visibilityState !== "hidden" && document.hasFocus());
    window.addEventListener("focus", changed);
    window.addEventListener("blur", changed);
    document.addEventListener("visibilitychange", changed);
    return () => {
      window.removeEventListener("focus", changed);
      window.removeEventListener("blur", changed);
      document.removeEventListener("visibilitychange", changed);
    };
  }, []);
  return focused;
}

export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export type PipelineFilter = "branch" | "all" | "running" | "failed";
export const pipelineFilters: [PipelineFilter, string][] = [
  ["branch", "pipelines.filter.branchShort"],
  ["all", "pipelines.filter.all"],
  ["running", "pipelines.filter.running"],
  ["failed", "pipelines.filter.failed"],
];
