import { useMemo } from "react";
import { useGitPreferences, type AiRequest } from "@/core/preferences/git-preferences";
import { storedValue } from "@/core/preferences/stored-value";
import type { RuleSet } from "../types/review.types";
import { chosenAi, readReviewAi } from "../utils/review-ai";
import { readRuleSets } from "../utils/rule-sets";

const savedSets = storedValue("forktail.reviewRules", readRuleSets);
const savedAi = storedValue("forktail.reviewAi", readReviewAi);

export function useReviewConfig() {
  const sets = savedSets.use();
  const { own } = savedAi.use();
  const { aiProvider: provider, aiModel: model, aiReasoning: reasoning } = useGitPreferences();
  const ai = useMemo(() => chosenAi(own, { provider, model, reasoning }), [own, provider, model, reasoning]);
  return {
    sets,
    setSets: (next: RuleSet[]) => savedSets.update(() => next),
    ai,
    setAi: (next: AiRequest) => savedAi.update(() => ({ own: next })),
  };
}
