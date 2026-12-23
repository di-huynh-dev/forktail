import { moveRepositoryKeys, readRecord, storedValue } from "@/core/preferences/stored-value";

export type StashTime = { id: string; createdAt?: number };
export type StashReminder = { snoozedUntil?: number; ignored?: string[] };
export type StashReminders = Record<string, StashReminder>;

export const stashReminderDays = [7, 14, 30, 0] as const;
export const snoozeDays = 7;
const day = 86_400_000;

export function readReminders(raw: string | null): StashReminders {
  return Object.fromEntries(
    readRecord(raw).flatMap(([repository, saved]) => {
      if (!saved || typeof saved !== "object") return [];
      const { snoozedUntil, ignored } = saved as Record<string, unknown>;
      const ids = Array.isArray(ignored) ? ignored.filter((id): id is string => typeof id === "string") : [];
      return [
        [
          repository,
          { ...(typeof snoozedUntil === "number" ? { snoozedUntil } : {}), ...(ids.length ? { ignored: ids } : {}) },
        ],
      ];
    }),
  );
}

export const snoozeStashes = (reminders: StashReminders, repository: string, now = Date.now()): StashReminders => ({
  ...reminders,
  [repository]: { ...reminders[repository], snoozedUntil: now + snoozeDays * day },
});

export const ignoreStash = (
  reminders: StashReminders,
  repository: string,
  id: string,
  existing: string[],
): StashReminders => ({
  ...reminders,
  [repository]: {
    ...reminders[repository],
    ignored: [...new Set([...(reminders[repository]?.ignored ?? []), id])].filter((item) => existing.includes(item)),
  },
});

export const moveReminders = moveRepositoryKeys<StashReminder>;

export function staleStashes<T extends StashTime>(
  stashes: T[],
  { days, now, reminder }: { days: number; now: number; reminder: StashReminder | undefined },
): (T & { createdAt: number })[] {
  if (!days || (reminder?.snoozedUntil ?? 0) > now) return [];
  return stashes
    .filter((stash): stash is T & { createdAt: number } => stash.createdAt !== undefined)
    .filter(({ id, createdAt }) => now - createdAt * 1000 >= days * day && !reminder?.ignored?.includes(id))
    .sort((a, b) => a.createdAt - b.createdAt);
}

export const stashAge = (createdAt: number, now: number) => Math.floor((now - createdAt * 1000) / day);

const store = storedValue("forktail.stashReminders", readReminders);
export const updateStashReminders = store.update;
export const useStashReminders = store.use;
