import type { InboxProject } from "../types/merge-requests.types";

export type OpenProject = Pick<InboxProject, "path" | "name" | "project" | "url">;
export type OpenReason = "invalid" | "otherProject" | "chooseProject";

const largestNumber = 2 ** 31 - 1;
const linkPattern = /^(https?:\/\/[^?#]+?)(?:\/-)?\/(?:merge_requests|pull)\/(\d+)(?:[/?#].*)?$/i;
const address = (url: string) =>
  url
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();

export function readRequest(text: string): { iid: number; page: string | null } | null {
  const value = text.trim();
  const [, page = null, linked] = linkPattern.exec(value) ?? [];
  const digits = linked ?? /^[!#]?(\d+)$/.exec(value)?.[1];
  const iid = Number(digits);
  return digits && iid >= 1 && iid <= largestNumber ? { iid, page } : null;
}

export function openTarget<T extends OpenProject>(
  projects: T[],
  path: string,
  text: string,
): { project: T | null; iid: number | null; reason: OpenReason | null } {
  const read = readRequest(text);
  const page = read?.page ?? null;
  const project =
    projects.find((item) => (page ? !!item.url && address(item.url) === address(page) : item.path === path)) ?? null;
  const reason = !read ? "invalid" : project ? null : page ? "otherProject" : "chooseProject";
  return { project, iid: read?.iid ?? null, reason };
}
