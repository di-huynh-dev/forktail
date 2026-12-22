export type StoredCredential = {
  origin: string;
  username: string | null;
  store: "helper" | "keychain" | "session" | "missing";
  helper: string | null;
  repositories: string[];
};
export type AiModel = {
  slug: string;
  name: string;
  description: string;
  defaultReasoning: string;
  reasoning: string[];
};
