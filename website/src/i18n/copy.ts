import type { ReactNode } from "react";

export type Rich = ReactNode;
type Pair = { title: string; text: Rich };
type Link = [string, string];

export type Copy = {
  skip: string;
  close: string;
  enlarge: (what: string) => string;
  nav: {
    home: string;
    primary: string;
    footer: string;
    features: string;
    compare: string;
    faq: string;
    download: string;
  };
  darkMode: string;
  toLight: string;
  toDark: string;
  headline: string;
  lead: string;
  tour: { watch: string; video: string; title: string; text: string };
  freeOpen: string;
  get: { any: string; phone: string; macos: string; windows: string; linux: string };
  meta: { any: string; macos: string; windows: string; linux: string };
  workspace: {
    sample: string;
    tryIt: string;
    show: string;
    filters: Record<"all" | "attention" | "changes" | "behind" | "failed" | "review", string>;
    columns: string[];
    changes: (count: number) => string;
    noChanges: string;
    toPull: (count: number) => string;
    toPush: (count: number) => string;
    toReview: (count: number) => string;
    upToDate: string;
    pipeline: Record<"failed" | "running" | "passed", string>;
    none: string;
    pull: string;
    pullNamed: (name: string) => string;
    pulling: string;
    pullingNamed: (name: string) => string;
    moved: (name: string, count: number) => string;
    undone: (name: string) => string;
    undo: string;
    shown: (count: number) => string;
    empty: string;
  };
  day: { title: string } & Record<"pull" | "graph" | "commit" | "review" | "ai", Pair & { alt: string }>;
  trouble: { title: string } & Record<"pipeline" | "conflict", Pair & { alt: string }>;
  undo: Pair & { reset: string; undo: string; before: string; after: string; back: string };
  extras: { title: string; items: (Pair & { id?: string })[] };
  data: { title: string; text: string; when: string; talksTo: string; rows: [string, Rich][] };
  fit: { title: string; lists: { title: string; items: string[] }[]; compare: string };
  download: {
    title: string;
    text: string;
    system: string;
    version: string;
    notes: string;
    terminal: string;
    script: string;
    copy: Record<"idle" | "copied" | "failed", string>;
    installMac: Rich;
    installLinux: Rich;
    assets: Record<
      "windowsExe" | "windowsMsi" | "linuxDeb" | "linuxRpm" | "linuxAppImage",
      { title: string; text: string }
    >;
    get: string;
    view: string;
    noteWindows: Pair;
    all: string;
    source: string;
    whatsNew: (tag: string) => string;
    notesLanguage: string;
    changelog: string;
  };
  start: { title: string; steps: Pair[] };
  open: { title: string; text: string; links: (Pair & { path: string })[] };
  questions: { title: string; items: [string, Rich][] };
  footer: { links: Link[] };
  compare: {
    breadcrumb: string;
    title: string;
    lead: Rich;
    table: string;
    criteria: string;
    rows: [string, ...Rich[]][];
    note: string;
    when: string;
    honest: string;
    fits: string;
    fitItems: Rich[];
    others: string;
    otherItems: Rich[];
    cta: { download: string; features: string; source: string };
    links: Link[];
  };
};
