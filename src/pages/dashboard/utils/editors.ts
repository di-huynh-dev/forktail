import type { DashboardEditor } from "../types/dashboard.types";

const known = [
  { id: "code", name: "VS Code" },
  { id: "cursor", name: "Cursor" },
];

const programName = (command: string) =>
  (/^\S+/.exec(command.trim())?.[0] ?? command)
    .split(/[\\/]/)
    .pop()!
    .replace(/\.(exe|cmd|bat|app)$/i, "");

export function workspaceEditors(installed: string[], configured: string): DashboardEditor[] {
  const program = programName(configured);
  const offered = known.map(({ id, name }) => ({
    id,
    name,
    command: id === program ? configured.trim() : id,
    found: id === program ? installed.includes(id) || configured.trim() !== id : installed.includes(id),
  }));
  if (!program || known.some(({ id }) => id === program)) return offered;
  return [{ id: "configured", name: program, command: configured.trim(), found: true }, ...offered];
}
