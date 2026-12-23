import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Icon } from "../components/icons";
import { useSite } from "../lib/site";

type Pipeline = "failed" | "running" | "passed";
type Repo = {
  name: string;
  group: string;
  branch: string;
  changes: number;
  ahead: number;
  behind: number;
  pipeline: Pipeline;
  review: number;
};

const repo = (group: string, name: string, rest: Partial<Repo> = {}): Repo => ({
  name: `acme-${name}`,
  group,
  branch: "main",
  changes: 0,
  ahead: 0,
  behind: 0,
  pipeline: "passed",
  review: 0,
  ...rest,
});

const REPOS = [
  repo("Commerce", "commerce", { changes: 5, ahead: 1, pipeline: "failed", review: 1 }),
  repo("Commerce", "payments", { branch: "feat/idempotency", behind: 2, pipeline: "running" }),
  repo("Commerce", "storefront", { branch: "release/2.4", changes: 2 }),
  repo("Commerce", "inventory", { review: 1 }),
  repo("Commerce", "shipping"),
  repo("Platform", "gateway", { behind: 4 }),
  repo("Platform", "auth", { ahead: 3, review: 1 }),
  repo("Platform", "events", { changes: 1 }),
  repo("Platform", "design"),
];
const GROUPS = ["Commerce", "Platform"];

const FILTERS = {
  all: { match: () => true },
  attention: {
    match: (r: Repo) => r.changes + r.ahead + r.behind + r.review > 0 || r.pipeline === "failed",
  },
  changes: { match: (r: Repo) => r.changes > 0 },
  behind: { match: (r: Repo) => r.behind > 0 },
  failed: { match: (r: Repo) => r.pipeline === "failed" },
  review: { match: (r: Repo) => r.review > 0 },
};
type Filter = keyof typeof FILTERS;
const FILTER_KEYS = Object.keys(FILTERS) as Filter[];

const SLIDE = { type: "spring", stiffness: 420, damping: 38 } as const;
const COLUMNS = "lg:grid lg:grid-cols-[1.5fr_1.2fr_0.82fr_0.82fr_0.82fr_0.85fr] lg:items-center lg:gap-x-3 lg:px-6";
const PIPELINES = {
  failed: { icon: "fail", look: "font-semibold text-failed" },
  running: { icon: "run", look: "text-muted" },
  passed: { icon: "pass", look: "text-muted" },
} as const;

function Cell({
  quiet = false,
  className = "",
  children,
}: {
  quiet?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <td role="cell" className={`${quiet ? "max-lg:sr-only" : "block"} ${className}`}>
      {children}
    </td>
  );
}

type RowProps = { repo: Repo; pulling: boolean; done: boolean; onPull: () => void };

function Row({ repo: r, pulling, done, onPull }: RowProps) {
  const t = useSite().t.workspace;
  const pipeline = PIPELINES[r.pipeline];
  return (
    <m.tr
      role="row"
      layout="position"
      data-repo={r.name}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      transition={SLIDE}
      style={
        done
          ? ({
              backgroundImage:
                "linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--action) 26%, transparent) 50%, transparent 70%)",
              backgroundSize: "230% 100%",
            } as CSSProperties)
          : undefined
      }
      className={`relative flex w-full flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-line px-4.5 py-3 lg:min-h-12 lg:py-1 ${COLUMNS} ${done ? "pull-sweep" : ""}`}
    >
      <th role="rowheader" scope="row" className="flex min-h-8 w-full items-center gap-3 text-left font-semibold">
        {r.name}
        {(r.behind > 0 || pulling) && (
          <button
            type="button"
            data-pull={r.name}
            aria-label={t.pullNamed(r.name)}
            aria-disabled={pulling}
            onClick={pulling ? undefined : onPull}
            className="needs-js relative inline-flex min-h-8 items-center gap-2 rounded-md border border-line-strong bg-raised px-3 after:absolute after:-inset-x-1 after:-inset-y-1.5 hover:border-action max-lg:ml-auto"
          >
            {pulling && <Icon name="run" className="motion-safe:animate-spin" />}
            {pulling ? t.pulling : t.pull}
          </button>
        )}
      </th>
      <Cell className="min-w-0 wrap-anywhere">
        <Icon name="branch" className="mr-1.5 align-[-0.12em] text-link" />
        <code>{r.branch}</code>
      </Cell>
      <Cell quiet={!r.changes}>
        {r.changes ? (
          <span className="text-changed">{t.changes(r.changes)}</span>
        ) : (
          <span className="text-muted">{t.noChanges}</span>
        )}
      </Cell>
      <Cell quiet={!r.ahead && !r.behind}>
        {r.behind > 0 && <span className="font-semibold text-link tabular-nums">{t.toPull(r.behind)}</span>}
        {r.ahead > 0 && <span className="text-ahead">{t.toPush(r.ahead)}</span>}
        {!r.ahead && !r.behind && <span className="text-muted">{t.upToDate}</span>}
      </Cell>
      <Cell quiet={r.pipeline === "passed"}>
        <span className={pipeline.look}>
          <Icon
            name={pipeline.icon}
            className={`mr-1.5 align-[-0.12em] ${r.pipeline === "running" ? "motion-safe:animate-spin" : ""}`}
          />
          {t.pipeline[r.pipeline]}
        </span>
      </Cell>
      <Cell quiet={!r.review}>
        {r.review ? (
          <span className="font-semibold text-link">{t.toReview(r.review)}</span>
        ) : (
          <span className="text-muted">
            <span aria-hidden="true">–</span>
            <span className="sr-only">{t.none}</span>
          </span>
        )}
      </Cell>
    </m.tr>
  );
}

function SmoothHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize[0].blockSize));
    watcher.observe(inner.current!);
    return () => watcher.disconnect();
  }, []);
  return (
    <m.div
      className="overflow-hidden"
      initial={false}
      animate={{ height }}
      transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <div ref={inner}>{children}</div>
    </m.div>
  );
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function Workspace() {
  const t = useSite().t.workspace;
  const panel = useRef<HTMLElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const [repos, setRepos] = useState(REPOS);
  const [filter, setFilter] = useState<Filter>("all");
  const [pulling, setPulling] = useState<string | null>(null);
  const [pulled, setPulled] = useState<{ name: string; behind: number }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const shown = repos.filter(FILTERS[filter].match);
  const last = pulled.at(-1);

  const change = (name: string, patch: Partial<Repo>) =>
    setRepos((all) => all.map((r) => (r.name === name ? { ...r, ...patch } : r)));

  async function pull({ name, behind }: Repo) {
    if (pulling) return;
    setPulling(name);
    setMessage(t.pullingNamed(name));
    for (let left = behind - 1; left > 0; left--) {
      await wait(1000 / behind);
      change(name, { behind: left });
    }
    await wait(1000 / behind);
    const focused = document.activeElement;
    const keepFocus = focused instanceof HTMLElement && focused.dataset.pull === name;
    flushSync(() => {
      change(name, { behind: 0 });
      setPulling(null);
      setPulled((all) => [...all, { name, behind }]);
      setMessage(t.moved(name, behind));
    });
    if (keepFocus) undoButton.current?.focus({ preventScroll: true });
  }

  function undo() {
    if (!last || pulling) return;
    flushSync(() => {
      change(last.name, { behind: last.behind });
      setPulled((all) => all.slice(0, -1));
      setMessage(t.undone(last.name));
    });
    const button = panel.current?.querySelector<HTMLElement>(`[data-pull="${last.name}"]`);
    (button ?? panel.current?.querySelector<HTMLElement>('[aria-pressed="true"]'))?.focus();
  }

  function follow(event: PointerEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--x", `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty("--y", `${event.clientY - box.top}px`);
  }

  const empty = shown.length === 0;
  const status = message ?? t.shown(shown.length);

  return (
    <section
      ref={panel}
      id="workspace"
      aria-labelledby="workspace-title"
      onPointerMove={follow}
      className="panel-in spotlight relative overflow-clip rounded-[14px] border border-line bg-panel text-base shadow-float"
    >
      <header className="flex flex-wrap items-baseline gap-x-4 px-4.5 pt-5 pb-3 lg:px-6">
        <h2 id="workspace-title" className="text-(length:--h4) font-[650] tracking-[-0.01em]">
          Workspace
        </h2>
        <p className="text-muted">
          {t.sample} <span className="needs-js">{t.tryIt}</span>
        </p>
      </header>
      <div role="group" aria-label={t.show} className="needs-js flex flex-wrap gap-1 px-2.5 pb-3.5 lg:px-4">
        {FILTER_KEYS.map((key) => {
          const active = key === filter;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFilter(key);
                setMessage(null);
              }}
              className={`relative min-h-11 rounded-lg px-3 transition-colors ${active ? "font-semibold" : "text-muted hover:bg-raised hover:text-text"}`}
            >
              {active && (
                <m.span
                  layoutId="active-filter"
                  transition={SLIDE}
                  className="absolute inset-0 rounded-lg border border-action bg-action/14"
                />
              )}
              <span className="relative">
                {t.filters[key]} <span className="tabular-nums">{repos.filter(FILTERS[key].match).length}</span>
              </span>
            </button>
          );
        })}
      </div>
      <SmoothHeight>
        <table role="table" aria-labelledby="workspace-title" className="block w-full">
          <thead role="rowgroup" className={`block max-lg:sr-only ${empty ? "sr-only" : ""}`}>
            <tr role="row" className={`border-t border-line py-2 text-left text-muted ${COLUMNS}`}>
              {t.columns.map((label) => (
                <th key={label} role="columnheader" scope="col" className="font-normal">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          {GROUPS.map((group) => {
            const rows = shown.filter((r) => r.group === group);
            return (
              <tbody key={group} role="rowgroup" className="relative block">
                <AnimatePresence initial={false} mode="popLayout">
                  {rows.length > 0 && (
                    <m.tr
                      key={group}
                      role="row"
                      layout="position"
                      transition={SLIDE}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, transition: { duration: 0.12 } }}
                      className="flex w-full border-t border-line px-4.5 pt-3.5 pb-1.5 text-muted lg:px-6"
                    >
                      <th role="rowheader" scope="rowgroup" className="font-semibold">
                        {group} <span className="tabular-nums">{rows.length}</span>
                      </th>
                    </m.tr>
                  )}
                  {rows.map((r) => (
                    <Row
                      key={r.name}
                      repo={r}
                      pulling={pulling === r.name}
                      done={pulled.some((p) => p.name === r.name)}
                      onPull={() => pull(r)}
                    />
                  ))}
                </AnimatePresence>
              </tbody>
            );
          })}
        </table>
        {empty && <p className="grid min-h-24 place-items-center border-t border-line px-4.5 text-center">{t.empty}</p>}
      </SmoothHeight>
      <div className="sticky bottom-0 flex min-h-14 items-center justify-between gap-3 border-t border-line bg-panel px-4.5 py-2 lg:px-6">
        <p role="status" className="text-muted">
          {status}
        </p>
        {last && (
          <button
            ref={undoButton}
            type="button"
            aria-disabled={!!pulling}
            onClick={undo}
            className="min-h-10 shrink-0 rounded-md border border-line-strong bg-raised px-3.5 font-semibold hover:border-action"
          >
            {t.undo}
          </button>
        )}
      </div>
    </section>
  );
}
