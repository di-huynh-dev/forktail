import * as m from "motion/react-m";
import { useState } from "react";
import { Button } from "../components/button";
import { useSite } from "../lib/site";

const COMMITS = ["Add tax rules", "Round per line", "Exempt EU invoices", "Fix JPY totals", "Test JPY totals"];
const SPRING = { type: "spring", stiffness: 260, damping: 26 } as const;

export function UndoDemo() {
  const { t } = useSite();
  const [head, setHead] = useState(COMMITS.length - 1);
  const [moved, setMoved] = useState(false);
  const reset = head < COMMITS.length - 1;
  const at = (index: number) => `${10 + index * 20}%`;

  function toggle() {
    setHead(reset ? COMMITS.length - 1 : COMMITS.length - 3);
    setMoved(true);
  }

  return (
    <div className="mt-[clamp(48px,6vw,80px)] grid items-center gap-x-14 gap-y-8 border-t border-line-strong/50 pt-[clamp(40px,5vw,64px)] lg:grid-cols-[1fr_1.42fr]">
      <div>
        <h3 className="mb-2 text-(length:--h3) leading-[1.25] font-semibold tracking-[-0.02em]">{t.undo.title}</h3>
        <p className="max-w-[58ch] text-muted">{t.undo.text}</p>
      </div>
      <div className="rounded-xl border border-line bg-panel px-4 py-6 sm:px-6">
        <div className="relative h-40" aria-hidden="true">
          <div className="absolute top-18 right-[10%] left-[10%] h-0.5 bg-lane" />
          <m.div
            className="absolute top-18 right-[10%] left-[10%] h-0.5 origin-left bg-action"
            initial={false}
            animate={{ scaleX: head / (COMMITS.length - 1) }}
            transition={SPRING}
          />
          <m.div
            className="absolute top-3 -ml-7 w-14 rounded-md bg-action py-0.5 text-center font-mono text-sm text-on-action"
            initial={false}
            animate={{ left: at(head) }}
            transition={SPRING}
          >
            main
          </m.div>
          {COMMITS.map((title, index) => {
            const kept = index <= head;
            return (
              <div key={title} className="absolute top-16 -ml-[10%] w-1/5 px-1 text-center" style={{ left: at(index) }}>
                <m.span
                  className="mx-auto block size-4.5 rounded-full border-[3px] bg-panel"
                  initial={false}
                  animate={{ scale: kept ? 1 : 0.7, borderColor: kept ? "var(--action)" : "var(--line-strong)" }}
                  transition={{ ...SPRING, delay: Math.abs(index - head) * 0.05 }}
                />
                <span
                  className={`mt-3 block text-sm leading-snug transition-colors ${kept ? "text-text" : "text-muted line-through"}`}
                >
                  {title}
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-base text-muted">
            {reset ? t.undo.after : moved ? t.undo.back : t.undo.before}
          </p>
          <Button size="sm" className="needs-js" onClick={toggle}>
            {reset ? t.undo.undo : t.undo.reset}
          </Button>
        </div>
      </div>
    </div>
  );
}
