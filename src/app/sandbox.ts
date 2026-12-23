// Test mode (`npm run sandbox`): settings live in memory so nothing is saved, and only the fake repositories open.
export function enterSandbox(content: string) {
  const { tabs, groups }: { tabs: string[]; groups: { name: string; paths: string[] }[] } = JSON.parse(content);
  const values = new Map<string, string>();
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key !== null) values.set(key, localStorage.getItem(key) ?? "");
    }
  } catch {
    /* Start from defaults. */
  }
  values.set("forktail.repositorySession", JSON.stringify({ paths: tabs, activePath: tabs[0] }));
  values.set("forktail.recentRepositories", "[]");
  values.set("forktail.lastRepositoryPath", tabs[0]);
  values.set(
    "forktail.repoGroups",
    JSON.stringify({ groups: groups.map(({ name, paths }) => ({ id: name, name, paths })), activeId: null }),
  );
  const storage: Storage = {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, String(value));
    },
    removeItem: (key) => {
      values.delete(key);
    },
    clear: () => values.clear(),
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
}
