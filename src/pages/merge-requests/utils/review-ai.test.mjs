import { test } from "node:test";
import assert from "node:assert/strict";
import { chosenAi, readReviewAi } from "./review-ai.ts";

const ai = (provider, model = "", reasoning = "") => ({ provider, model, reasoning });

test("without a choice of its own the review uses the AI of commit messages, with low reasoning for Claude", () => {
  assert.deepEqual(chosenAi(null, ai("claude", "opus", "high")), ai("claude", "opus", "low"));
  assert.deepEqual(chosenAi(null, ai("openrouter", "acme/model")), ai("openrouter", "acme/model"));
});

test("Codex is never used for a review", () => {
  assert.equal(chosenAi(null, ai("codex")), null);
  assert.equal(chosenAi(ai("codex"), ai("claude")), null);
  assert.deepEqual(chosenAi(ai("claude", "sonnet", "medium"), ai("codex")), ai("claude", "sonnet", "medium"));
});

test("only a known provider is read back", () => {
  const own = (value) => readReviewAi(JSON.stringify({ own: value })).own;
  assert.deepEqual(own(ai("claude", "sonnet", "low")), ai("claude", "sonnet", "low"));
  assert.deepEqual(own({ provider: "claude", model: 3 }), ai("claude"));
  assert.equal(own({ provider: "codex" }), null);
  for (const raw of [null, "", "{", "[]", "null", '{"own":7}', '{"own":{"provider":"later"}}'])
    assert.deepEqual(readReviewAi(raw), { own: null }, String(raw));
});
