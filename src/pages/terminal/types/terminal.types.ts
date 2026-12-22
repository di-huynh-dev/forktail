export type Activity = {
  id: number;
  operation: string;
  startedAt: number;
  durationMs: number | null;
  status: "running" | "success" | "error";
  exitCode: number | null;
  output: string;
  hooks: { name: string; exitCode: number | null; durationMs: number | null }[];
  hooksAvailable: boolean;
  truncated: boolean;
};
export type Output = { kind: "data"; data: number[] } | { kind: "exit" } | { kind: "error"; data: string };
