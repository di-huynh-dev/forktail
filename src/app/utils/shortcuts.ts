export type ShortcutContext = "graph" | "files" | "commit" | "review";
export type Shortcut = { keys: string; description: string };
export type ShortcutGroup = { id: "general" | "navigation" | ShortcutContext; title: string; shortcuts: Shortcut[] };
type Platform = { modifier: string; control: string; alt: string; mac: boolean };
type Translate = (key: string, values?: Record<string, string | number>) => string;

export function shortcutGroups(t: Translate, { modifier, control, alt, mac }: Platform): ShortcutGroup[] {
  const mod = `${modifier} + `,
    ctrl = `${control} + `,
    click = t("shortcuts.keys.click");
  const group = (id: ShortcutGroup["id"], shortcuts: [keys: string, description: string][]): ShortcutGroup => ({
    id,
    title: t(`shortcuts.group.${id}`),
    shortcuts: shortcuts.map(([keys, description]) => ({ keys, description: t(description) })),
  });
  return [
    group("general", [
      [`${mod}P`, "shortcuts.openPalette"],
      [`${mod}Shift + H`, "shortcuts.openWorkspace"],
      [`${mod}1 / 2`, "shortcuts.switchGraphFiles"],
      [`${mod}N`, "shortcuts.newRepositoryTab"],
      [`${mod}W`, "shortcuts.closeRepositoryTab"],
      [`${ctrl}Tab / ${ctrl}Shift + Tab`, "shortcuts.nextPreviousRepository"],
      [`${ctrl}\``, "shortcuts.toggleTerminal"],
      [`${mod}+ / - / 0`, "shortcuts.zoom"],
      [`${mod}Z · ${mod}Shift + Z`, "shortcuts.undoRedo"],
      ["?", "shortcuts.showGuide"],
    ]),
    group("navigation", [
      [t("shortcuts.keys.arrows"), "shortcuts.previousNextItem"],
      [mac ? "Home / End · ⌘ + ↑ / ↓" : "Home / End", "shortcuts.firstLastItem"],
      [t("shortcuts.keys.tabEnter"), "shortcuts.moveFocus"],
      ["Tab · ↑ / ↓ / ← / → · Home / End", "shortcuts.resizePanels"],
    ]),
    group("graph", [
      [`${mod}F`, "shortcuts.searchCommits"],
      [`${mod}${click} · Shift + ${click}`, "shortcuts.selectMultipleCommits"],
      ["→ / L", "shortcuts.openFirstFile"],
      ["Esc", "shortcuts.clearCommitSelection"],
    ]),
    group("files", [
      ["← / H", "pipelines.returnToGraph"],
      ["Esc", "shortcuts.closeDiff"],
      [`${alt} + ↑ / ↓`, "shortcuts.previousNextHunk"],
      [`${mod}F · Enter / Shift + Enter`, "shortcuts.findInFile"],
      [`${mod}${click}`, "shortcuts.toggleFileSelection"],
      [`Shift + ${click} / ↑ / ↓`, "shortcuts.selectFileRange"],
      ["S / U", "shortcuts.stageSelected"],
      [`${mod}Shift + S / U`, "shortcuts.stageAll"],
    ]),
    group("commit", [
      [t("shortcuts.keys.commit", { modifier }), "shortcuts.createCommit"],
      [`${mod}Shift + M`, "shortcuts.focusCommitSummary"],
    ]),
    group("review", [
      ["J / K", "shortcuts.nextPreviousFile"],
      ["V", "shortcuts.markViewed"],
      [t("shortcuts.keys.commit", { modifier }), "shortcuts.sendComment"],
    ]),
  ];
}

const panels: [ShortcutContext, string][] = [
  ["commit", ".commit-form"],
  ["graph", ".history-panel"],
  ["files", ".diff-panel, .changes-panel, .file-history-panel"],
];
export const shortcutContext = (element: Pick<Element, "closest"> | null): ShortcutContext | null =>
  panels.find(([, selector]) => element?.closest(selector))?.[0] ?? null;

const spellings: [RegExp, string][] = [
  [/⌘/g, " cmd "],
  [/⌃/g, " ctrl "],
  [/⌥/g, " alt "],
  [/↑/g, " up "],
  [/↓/g, " down "],
  [/←/g, " left "],
  [/→/g, " right "],
  [/\bcommand\b(?=\s*(\+|$))/g, " cmd "],
  [/\bcontrol\b/g, " ctrl "],
  [/\boption\b/g, " alt "],
  [/\bescape\b/g, " esc "],
];
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const spelled = (text: string) => spellings.reduce((value, [from, to]) => value.replace(from, to), plain(text));
const words = (text: string) => text.split(/[\s+/·]+/).filter(Boolean);

export function visibleShortcuts(
  groups: ShortcutGroup[],
  { query, context, onlyContext }: { query: string; context: ShortcutContext | null; onlyContext: boolean },
): ShortcutGroup[] {
  const text = words(plain(query));
  const typedKeys = /[+⌘⌃⌥↑↓←→]/.test(query);
  const keys = words(spelled(query));
  const inText = (group: ShortcutGroup, { description }: Shortcut) => {
    const haystack = plain(`${group.title} ${description}`);
    return !typedKeys && text.every((word) => haystack.includes(word));
  };
  const inKeys = (shortcut: Shortcut) => {
    const own = words(spelled(shortcut.keys));
    return keys.every((key) => own.includes(key));
  };
  const first = groups.filter(({ id }) => id === context);
  const others = groups.filter(({ id }) => id !== context && (!onlyContext || id === "general" || id === "navigation"));
  return [...first, ...others]
    .map((group) => ({
      ...group,
      shortcuts: group.shortcuts.filter((shortcut) => !query.trim() || inText(group, shortcut) || inKeys(shortcut)),
    }))
    .filter(({ shortcuts }) => shortcuts.length);
}
