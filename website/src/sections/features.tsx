import { useScroll, useSpring } from "motion/react";
import * as m from "motion/react-m";
import { useRef, type ReactNode } from "react";
import { Shot, type ShotName } from "../components/shot";
import { useSite } from "../lib/site";
import { SectionTitle } from "./section";

const FEATURES: { key: "pull" | "graph" | "commit" | "review" | "ai"; shot: ShotName; split?: boolean }[] = [
  { key: "pull", shot: "pull", split: true },
  { key: "graph", shot: "graph", split: true },
  { key: "commit", shot: "staging" },
  { key: "review", shot: "review" },
  { key: "ai", shot: "ai-review" },
];

function Commit({ children }: { children: ReactNode }) {
  return (
    <div className="relative">
      <m.span
        aria-hidden="true"
        className="absolute top-[0.35em] -left-[47px] hidden size-4 rounded-full border-[3px] border-lane bg-page text-(length:--h3) lg:block"
        whileInView={{ borderColor: "var(--action)", backgroundColor: "var(--action)", scale: [1, 1.5, 1] }}
        viewport={{ once: true, margin: "0px 0px -40% 0px" }}
        transition={{ duration: 0.45 }}
      />
      {children}
    </div>
  );
}

export function Features() {
  const { day } = useSite().t;
  const track = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start 60%", "end 60%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 160, damping: 32 });

  return (
    <section id="features" className="py-[clamp(64px,9vw,120px)]">
      <div className="wrap">
        <SectionTitle>{day.title}</SectionTitle>
        <div ref={track} className="relative mt-[clamp(48px,6vw,80px)] lg:pl-16">
          <div aria-hidden="true" className="absolute inset-y-0 left-6 hidden w-0.5 rounded bg-lane lg:block">
            <m.div className="size-full origin-top bg-action" style={{ scaleY: progress }} />
          </div>
          <div className="grid gap-[clamp(64px,8vw,112px)]">
            {FEATURES.map(({ key, shot, split }) => (
              <article
                key={key}
                className={split ? "grid items-center gap-x-14 gap-y-7 lg:grid-cols-[1fr_1.6fr]" : "grid gap-7"}
              >
                <Commit>
                  <div
                    className={split ? "grid gap-3" : "grid items-baseline gap-x-14 gap-y-2.5 lg:grid-cols-[1fr_1.2fr]"}
                  >
                    <h3 className="text-(length:--h3) leading-[1.25] font-semibold tracking-[-0.02em]">
                      {day[key].title}
                    </h3>
                    <p className="max-w-[58ch] text-muted">{day[key].text}</p>
                  </div>
                </Commit>
                <Shot name={shot} alt={day[key].alt} />
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
