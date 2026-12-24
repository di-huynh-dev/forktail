import { aiProviders, type AiRequest } from "@/core/preferences/git-preferences";

export const aiName = ({ provider, model, reasoning }: AiRequest) =>
  [aiProviders.find(({ id }) => id === provider)?.name ?? provider, model, reasoning].filter(Boolean).join(", ");
