import { useInView } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import { builtRelease } from "../lib/releases";
import { useSite } from "../lib/site";
import { Bird } from "./icons";

const FLIGHT = "M-20 128 C 180 128, 250 40, 430 40 S 760 112, 1220 22";
const AWAY = { x: -320, y: 60, rotate: 14, opacity: 0 };

export function Footer() {
  const { base, home, page, t } = useSite();
  const links: [string, string][] =
    page === "home"
      ? [[t.nav.compare, "compare/"], ...t.footer.links]
      : [[t.nav.home, home], ...t.compare.links, [builtRelease.tag, builtRelease.releaseUrl]];
  const ref = useRef<HTMLElement>(null);
  const near = useInView(ref);
  const seen = useInView(ref, { amount: 0.5 });
  const [flown, setFlown] = useState(false);
  useEffect(() => {
    if (seen) setFlown(true);
    else if (!near) setFlown(false);
  }, [seen, near]);
  return (
    <footer ref={ref} className="relative overflow-hidden bg-ink text-foam dark:border-t dark:border-line">
      <svg
        className="pointer-events-none absolute inset-x-0 top-6 h-36 w-full fill-none stroke-[#1f4d59] stroke-2"
        viewBox="0 0 1200 150"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <m.path
          d={FLIGHT}
          vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: flown ? 1 : 0 }}
          transition={{ duration: 1.8, ease: [0.4, 0, 0.2, 1] }}
        />
      </svg>
      <div className="wrap relative flex flex-wrap items-end justify-between gap-x-14 gap-y-7 pt-36 pb-14">
        <p
          lang="en"
          className="flex items-center gap-4 font-display text-[clamp(1.75rem,3.6vw,2.75rem)] leading-none font-[650] tracking-[-0.035em] text-mint"
        >
          Git in flight.
          <m.span
            className="block w-[1.15em] shrink-0"
            initial={AWAY}
            animate={flown ? { x: 0, y: 0, rotate: 0, opacity: 1 } : AWAY}
            transition={{ type: "spring", stiffness: 42, damping: 13, delay: 0.25 }}
          >
            <Bird />
          </m.span>
        </p>
        <nav aria-label={t.nav.footer} className="flex flex-wrap gap-x-5">
          {[...links, ["llms.txt", `${base}llms.txt`]].map(([label, href]) => (
            <a
              key={label}
              className="py-2.5 underline outline-mint hover:decoration-2"
              href={href}
              rel={href.startsWith("http") ? "noopener" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
