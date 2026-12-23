import { LazyMotion, MotionConfig, domMax } from "motion/react";
import type { ReactNode } from "react";
import { SiteContext, type Site } from "../lib/site";
import { Footer } from "./footer";
import { Header } from "./header";

export function Page({ site, children }: { site: Site; children: ReactNode }) {
  return (
    <SiteContext value={site}>
      <LazyMotion features={domMax} strict>
        <MotionConfig reducedMotion="user">
          <a
            href="#main"
            className="absolute top-2 -left-[9999px] z-50 rounded-lg bg-action px-4 py-2.5 text-on-action focus:left-4"
          >
            {site.t.skip}
          </a>
          <Header />
          <main id="main">{children}</main>
          <Footer />
        </MotionConfig>
      </LazyMotion>
    </SiteContext>
  );
}
