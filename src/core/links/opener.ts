import { resolveLink, type LinkAddress, type LinkProblemKind } from "./web-url";

export type Link = LinkAddress & {
  provider: "gitlab" | "github" | "web";
  fix?: { label: string; run: () => void };
};
export type LinkProblem = { kind: LinkProblemKind; link: Link; url: string | null; project: string | null };

export function createLinkOpener(openInBrowser: (url: string) => Promise<void>) {
  let problem: LinkProblem | null = null;
  const opening = new Set<string>();
  const listeners = new Set<() => void>();
  const show = (next: LinkProblem | null) => {
    if (!next && !problem) return;
    if (next && problem?.kind === next.kind && problem.link === next.link) return;
    problem = next;
    for (const listener of listeners) listener();
  };
  return {
    current: () => problem,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dismiss: () => show(null),
    async open(link: Link) {
      const { url, project, problem: refused } = resolveLink(link);
      if (refused || !url) {
        show({ kind: refused ?? "missing", link, url: null, project });
        return;
      }
      if (opening.has(url)) return;
      opening.add(url);
      try {
        await openInBrowser(url);
        show(null);
      } catch {
        show({ kind: "browser", link, url, project });
      } finally {
        opening.delete(url);
      }
    },
  };
}
