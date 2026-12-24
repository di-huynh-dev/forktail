import type { AiProvider } from "@/core/preferences/git-preferences";
import { Channel, invoke } from "@/libs/tauri/tauri-core";
import type { AiModel, PartText, Prepared, ReviewEvent, ReviewRequest } from "../types/review.types";

const reviewApi = {
  prepare: (args: { request: ReviewRequest }): Promise<Prepared> => invoke("review_prepare", args),
  part: (args: { id: string; part: number }): Promise<PartText> => invoke("review_part", args),
  run: (args: { id: string; parts: number[] | null }, onMessage: (event: ReviewEvent) => void): Promise<void> => {
    const onEvent = new Channel<ReviewEvent>();
    onEvent.onmessage = onMessage;
    return invoke("review_run", { ...args, onEvent });
  },
  cancel: (id: string): Promise<void> => invoke("review_cancel", { id }),
  locate: (args: {
    id: string;
    places: { path: string; line: number | null; code: string }[];
  }): Promise<(number | null)[]> => invoke("review_locate", args),
  models: (args: { provider: AiProvider }): Promise<AiModel[]> => invoke("ai_models", args),
  chooseRuleFile: (args: { language: string }): Promise<string | null> => invoke("select_rule_file", args),
};

export default reviewApi;
