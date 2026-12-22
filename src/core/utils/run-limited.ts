export async function runLimited<Item>(items: Item[], limit: number, task: (item: Item) => Promise<void>) {
  const queue = [...items];
  const worker = async () => {
    while (queue.length) await task(queue.shift()!).catch(() => {});
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
