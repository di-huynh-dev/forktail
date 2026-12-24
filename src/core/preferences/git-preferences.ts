import { useSyncExternalStore } from "react";
import { stashReminderDays } from "@/core/git/stale-stashes";

// How Forktail runs Git for commits and pushes. Read when the command runs, so the
// commit form and the push menu don't need to pass it around.
// The AI that writes commit messages. Empty model and reasoning keep the provider's own
// configuration; the choice only applies to Forktail.
export type AiProvider = "codex" | "claude" | "openrouter" | "antigravity";
export type AiRequest = { provider: AiProvider; model: string; reasoning: string };
export const aiProviders: { id: AiProvider; name: string }[] = [
  { id: "codex", name: "Codex" },
  { id: "claude", name: "Claude Code" },
  { id: "openrouter", name: "OpenRouter" },
  { id: "antigravity", name: "Antigravity" },
];
// Minutes between background fetches of the active repository; 0 turns them off.
export const autoFetchIntervals = [0, 1, 5, 15, 30] as const;
export const largeFileSizes = [1, 5, 10, 50, 0];
export type GitPreferences = {
  autoFetchMinutes: number;
  autoPrune: boolean;
  skipHooks: boolean;
  pushSuggestions: boolean;
  stashReminderDays: number;
  largeFileMb: number;
  commitMessagePrompt: string;
  commitExplanationPrompt: string;
  aiProvider: AiProvider;
  aiModel: string;
  aiReasoning: string;
};
// Instructions the AI receives before the diff when the commit form generates a message.
export const defaultCommitMessagePrompt = `Write a Git commit message for the changes below, following the usual Git conventions.
- Summary line: imperative mood ("Add", "Fix", not "Added"), capitalized, ideally under 50 characters and never over 72, no trailing period. Match the style of the recent commit subjects: use Conventional Commits prefixes (feat:, fix:…) only if the repository already does.
- Then a blank line and a short description: always include one, in 1 to 3 short sentences or a few bullets, wrapped at 72 characters, explaining what changed and why rather than how.
- Write in English.`;
// Instructions the AI receives before the commits when someone asks what a commit does.
export const defaultCommitExplanationPrompt = `Explain the commits below to someone who knows the project but has not read these changes.
- For each commit: what it changes and why, in plain language, then the effect on behaviour and the files or areas it touches. Mention risks, edge cases or things worth checking only when the diff shows them.
- With more than one commit, add a short summary at the end of what the group does as a whole and how the commits relate.
- Describe what the diff shows; do not guess at intent that is not visible in it.
- Write in English.`;
// Prune drops remote-tracking branches deleted on the remote at every fetch, like `fetch --prune`.
export const defaultGitPreferences: GitPreferences = {
  autoFetchMinutes: 5,
  autoPrune: true,
  skipHooks: false,
  pushSuggestions: true,
  stashReminderDays: 14,
  largeFileMb: 5,
  commitMessagePrompt: defaultCommitMessagePrompt,
  commitExplanationPrompt: defaultCommitExplanationPrompt,
  aiProvider: "codex",
  aiModel: "",
  aiReasoning: "",
};
// Only values that differ from the default are stored, so improvements to the defaults
// (like the prompt) reach people who never changed them.
const storageKeys: Record<keyof GitPreferences, string> = {
  autoFetchMinutes: "forktail.autoFetchMinutes",
  autoPrune: "forktail.autoPrune",
  skipHooks: "forktail.skipHooks",
  pushSuggestions: "forktail.pushSuggestions",
  stashReminderDays: "forktail.stashReminderDays",
  largeFileMb: "forktail.largeFileMb",
  commitMessagePrompt: "forktail.commitMessagePrompt",
  commitExplanationPrompt: "forktail.commitExplanationPrompt",
  aiProvider: "forktail.aiProvider",
  aiModel: "forktail.aiModel",
  aiReasoning: "forktail.aiReasoning",
};
const fields = Object.keys(storageKeys) as (keyof GitPreferences)[];

const listeners = new Set<() => void>();
let memory: GitPreferences | null = null; // Used when storage is unavailable.
let cache = { key: null as string | null, value: defaultGitPreferences };
export function gitPreferences(): GitPreferences {
  if (memory) return memory;
  let saved: (string | null)[];
  try {
    saved = fields.map((field) => localStorage.getItem(storageKeys[field]));
  } catch {
    return defaultGitPreferences;
  }
  const key = JSON.stringify(saved);
  if (key === cache.key) return cache.value;
  const [
    autoFetch,
    autoPrune,
    skipHooks,
    pushSuggestions,
    stashDays,
    largeFile,
    prompt,
    explanationPrompt,
    provider,
    model,
    reasoning,
  ] = saved;
  cache = {
    key,
    value: {
      autoFetchMinutes:
        autoFetchIntervals.find((minutes) => String(minutes) === autoFetch) ?? defaultGitPreferences.autoFetchMinutes,
      autoPrune: autoPrune === null ? defaultGitPreferences.autoPrune : autoPrune === "true",
      skipHooks: skipHooks === "true",
      pushSuggestions: pushSuggestions !== "false",
      stashReminderDays:
        stashReminderDays.find((days) => String(days) === stashDays) ?? defaultGitPreferences.stashReminderDays,
      largeFileMb: largeFileSizes.find((size) => String(size) === largeFile) ?? defaultGitPreferences.largeFileMb,
      commitMessagePrompt: prompt ?? defaultCommitMessagePrompt,
      commitExplanationPrompt: explanationPrompt ?? defaultCommitExplanationPrompt,
      aiProvider: aiProviders.find((item) => item.id === provider)?.id ?? defaultGitPreferences.aiProvider,
      aiModel: model ?? "",
      aiReasoning: reasoning ?? "",
    },
  };
  return cache.value;
}
export function setGitPreferences(update: Partial<GitPreferences>) {
  const next = { ...gitPreferences(), ...update };
  try {
    for (const field of fields) {
      if (next[field] === defaultGitPreferences[field]) localStorage.removeItem(storageKeys[field]);
      else localStorage.setItem(storageKeys[field], String(next[field]));
    }
    memory = null;
  } catch {
    memory = next;
  }
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useGitPreferences = () => useSyncExternalStore(subscribe, gitPreferences, gitPreferences);
