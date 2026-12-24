import type { AiProvider, AiRequest } from "@/core/preferences/git-preferences";

export type SavedAi = { own: AiRequest | null };

export const reviewProviders: AiProvider[] = ["claude", "openrouter", "antigravity"];

export function readReviewAi(raw: string | null): SavedAi {
  try {
    const saved = JSON.parse(raw ?? "null")?.own as Partial<Record<keyof AiRequest, unknown>> | null | undefined;
    const provider = reviewProviders.find((item) => item === saved?.provider);
    const text = (value: unknown) => (typeof value === "string" ? value : "");
    return { own: provider ? { provider, model: text(saved?.model), reasoning: text(saved?.reasoning) } : null };
  } catch {
    return { own: null };
  }
}

export const startingAi = (provider: AiProvider, model = ""): AiRequest => ({
  provider,
  model,
  reasoning: provider === "claude" ? "low" : "",
});

export function chosenAi(saved: AiRequest | null, commits: AiRequest): AiRequest | null {
  const chosen = saved ?? startingAi(commits.provider, commits.model);
  return reviewProviders.includes(chosen.provider) ? chosen : null;
}
