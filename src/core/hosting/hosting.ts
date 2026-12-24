export type HostProvider = "github" | "gitlab";

export type HostRemote = {
  provider: HostProvider;
  name: string;
  host: string;
  project: string;
  instance: string;
  origin?: string | null;
};

export type HostTarget = { provider: HostProvider; path: string; remote: string; instance: string };

export type HostUser = { name: string; username: string };
export type HostConnection = HostUser & { instance: string };

export type HostError = { code: string; retryAfter?: number | null; reason?: string | null };

export function hostError(error: unknown): HostError {
  return error && typeof error === "object" && "code" in error && typeof error.code === "string"
    ? (error as HostError)
    : { code: "internal" };
}

const uncertainCodes = ["network", "server", "invalid_response", "internal"].concat(
  ["glab", "gh"].flatMap((cli) => [`${cli}_failed`, `${cli}_timeout`]),
);

export const uncertainWrite = (error: unknown) => uncertainCodes.includes(hostError(error).code);
