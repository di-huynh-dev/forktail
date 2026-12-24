export type LinkAddress = {
  url: string | null | undefined;
  instance: string | null;
  project?: string | null;
  page?: string | null;
};
export type LinkProblemKind = "instance" | "project" | "untrusted" | "missing" | "browser";

export const encodedPath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export function trustedUrl(raw: string, instance: string): string | null {
  try {
    const url = new URL(raw);
    const base = new URL(instance);
    return url.protocol === "https:" &&
      url.origin === base.origin &&
      !url.username &&
      !url.password &&
      `${url.pathname}/`.startsWith(`${base.pathname.replace(/\/+$/, "")}/`)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function projectUrl(
  { project, origin }: { project: string; origin?: string | null },
  instance: string | null,
): string | null {
  if (!instance || !URL.canParse(instance)) return null;
  const prefix = new URL(instance).pathname.replace(/^\/+|\/+$/g, "");
  const inside = origin && prefix ? project.startsWith(`${prefix}/`) : true;
  const names = (origin && prefix ? project.slice(prefix.length + 1) : project).split("/");
  if (!inside || names.some((name) => !name || name === "." || name === "..")) return null;
  return trustedUrl(`${instance.replace(/\/+$/, "")}/${names.map(encodeURIComponent).join("/")}`, instance);
}

export function resolveLink({ url, instance, project, page }: LinkAddress): {
  url: string | null;
  project: string | null;
  problem: Exclude<LinkProblemKind, "browser"> | null;
} {
  const home = project && instance ? trustedUrl(project, instance) : null;
  if (instance === null) return { url: null, project: null, problem: "instance" };
  if (url) {
    const trusted = trustedUrl(url, instance);
    return { url: trusted, project: home, problem: trusted ? null : "untrusted" };
  }
  if (!home) return { url: null, project: null, problem: "project" };
  return page
    ? { url: `${home.replace(/\/+$/, "")}/${page}`, project: home, problem: null }
    : { url: null, project: home, problem: "missing" };
}
