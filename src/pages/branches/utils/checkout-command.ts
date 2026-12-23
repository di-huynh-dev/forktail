import type { GitRef } from "@/core/types/git.types";

export type CheckoutCommand = { plain: string } | { posix: string; powershell: string | null } | { taken: string };

const needsNoQuotes = /^[A-Za-z0-9_./-]+$/;
const posixQuote = (value: string) => (needsNoQuotes.test(value) ? value : `'${value.replace(/'/g, "'\\''")}'`);
const powershellQuote = (value: string) =>
  needsNoQuotes.test(value) ? value : `'${value.replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`;

export function checkoutCommand({
  kind,
  name,
  remote,
  refs,
}: {
  kind: "local" | "remote";
  name: string;
  remote: string | null;
  refs: Pick<GitRef, "kind" | "name" | "upstream">[];
}): CheckoutCommand | null {
  if (!refs.some((ref) => ref.kind === kind && ref.name === name)) return null;
  const locals = refs.filter((ref) => ref.kind === "local");
  let parts = ["git", "switch", name];
  if (kind === "remote") {
    if (!remote || name.endsWith("/HEAD")) return null;
    const own = name.slice(remote.length + 1);
    const tracking = locals.filter(({ upstream }) => upstream === name);
    const match = tracking.length === 1 ? tracking[0] : tracking.find((ref) => ref.name === own);
    if (match) parts = ["git", "switch", match.name];
    else if (tracking.length) return { taken: tracking[tracking.length - 1].name };
    else if (locals.some((ref) => ref.name === own)) return { taken: own };
    else {
      const start = refs.some((ref) => ref.kind !== "remote" && ref.name === name) ? `refs/remotes/${name}` : name;
      parts = ["git", "switch", "--create", own, "--track", start];
    }
  }
  if (parts.every((part) => needsNoQuotes.test(part))) return { plain: parts.join(" ") };
  return {
    posix: parts.map(posixQuote).join(" "),
    powershell: parts.some((part) => part.includes('"')) ? null : parts.map(powershellQuote).join(" "),
  };
}
