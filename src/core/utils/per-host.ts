export function createHostQueue(limit: number) {
  const running = new Map<string, number>();
  const waiting = new Map<string, (() => void)[]>();
  const enter = (host: string) => {
    const count = running.get(host) ?? 0;
    if (count < limit) {
      running.set(host, count + 1);
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => waiting.set(host, [...(waiting.get(host) ?? []), resolve]));
  };
  const leave = (host: string) => {
    const next = waiting.get(host)?.shift();
    if (next) next();
    else running.set(host, (running.get(host) ?? 1) - 1);
  };
  return async <Value>(host: string, request: () => Promise<Value>): Promise<Value> => {
    await enter(host);
    try {
      return await request();
    } finally {
      leave(host);
    }
  };
}

export const perHost = createHostQueue(2);
