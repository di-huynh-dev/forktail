import { envKind, isCiPath, isKeyName, isLockfile, isMigrationPath } from "@/core/git/path-kinds";
import type { CheckedFile } from "../types/changes.types";

export type CheckGroup = {
  group: "env" | "keys" | "removed" | "envExample" | "ci" | "migrations" | "lockfiles" | "large";
  review: boolean;
  files: CheckedFile[];
};

export const megabyte = 1024 * 1024;
const isDeleted = ({ status }: CheckedFile) => status === "deleted";
const isEnv = ({ path }: CheckedFile) => envKind(path) === "secret";
const isKey = ({ path, privateKey }: CheckedFile) => privateKey || isKeyName(path);

export function checkGroups(files: CheckedFile[], largeMb: number): CheckGroup[] {
  const rules: [CheckGroup["group"], (file: CheckedFile) => boolean][] = [
    ["env", (file) => isEnv(file) && !isDeleted(file)],
    ["keys", (file) => isKey(file) && !isDeleted(file)],
    ["removed", (file) => (isEnv(file) || isKey(file)) && isDeleted(file)],
    ["envExample", ({ path }) => envKind(path) === "example"],
    ["ci", ({ path }) => isCiPath(path)],
    ["migrations", ({ path }) => isMigrationPath(path)],
    ["lockfiles", ({ path }) => isLockfile(path)],
    ["large", ({ size }) => largeMb > 0 && size !== null && size >= largeMb * megabyte],
  ];
  return rules.flatMap(([group, matches]) => {
    const found = files.filter(matches);
    return found.length ? [{ group, review: group === "env" || group === "keys", files: found }] : [];
  });
}

export const reviewPaths = (files: CheckedFile[]): string[] => [
  ...new Set(
    checkGroups(files, 0).flatMap(({ review, files: found }) => (review ? found.map(({ path }) => path) : [])),
  ),
];
