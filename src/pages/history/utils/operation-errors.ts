import { decodeMessage } from "@/core/i18n/i18n";

export const mergeBlockedByLocalChanges = (error: unknown) =>
  decodeMessage(error)?.key === "merge.error.dirtyWorkingTree";

export function operationFailureDetail(error: unknown): string {
  const coded = decodeMessage(error);
  return (coded?.key.endsWith(".error.notCompleted") && coded.params.detail) || String(error);
}
