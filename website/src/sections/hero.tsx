import { useState, type CSSProperties } from "react";
import { Button, ButtonLink } from "../components/button";
import { Dialog } from "../components/dialog";
import { Icon } from "../components/icons";
import type { Copy } from "../i18n/copy";
import { assetSize, useRelease, useVisitor, type Release, type Visitor } from "../lib/releases";
import { useSite } from "../lib/site";
import { Lanes } from "./lanes";
import { Workspace } from "./workspace";

type Offer = { label: string; href: string; meta: string };

function primaryDownload({ get, meta }: Copy, visitor: Visitor | null, { assets }: Release): Offer {
  const everywhere = { label: get.any, href: "#download", meta: meta.any };
  if (!visitor) return everywhere;
  if (visitor.isMobile) return { ...everywhere, label: get.phone };
  if (visitor.os === "macos") return { label: get.macos, href: "#download-macos", meta: meta.macos };
  if (visitor.os === "windows") {
    return {
      label: get.windows,
      href: assets.windowsExe.available ? assets.windowsExe.url : "#download-windows",
      meta: [meta.windows, assetSize(assets.windowsExe)].filter(Boolean).join(", "),
    };
  }
  if (visitor.os === "linux") return { label: get.linux, href: "#download-linux", meta: meta.linux };
  return everywhere;
}

export function Hero() {
  const { base, t } = useSite();
  const release = useRelease();
  const download = primaryDownload(t, useVisitor(), release);
  const [tour, setTour] = useState(false);

  return (
    <section className="pb-[clamp(24px,3vw,40px)]">
      <div className="relative">
        <Lanes />
        <div className="wrap relative grid justify-items-center pt-[clamp(36px,5.5vw,76px)] pb-[clamp(36px,4.5vw,60px)] text-center">
          <h1 aria-label={t.headline} className="text-(length:--h1) leading-[1.04] font-[650] tracking-[-0.035em]">
            {t.headline.split(" ").map((word, i) => (
              <span key={word} aria-hidden="true">
                <span className="word" style={{ "--i": i } as CSSProperties}>
                  <span>{word}</span>
                </span>{" "}
              </span>
            ))}
          </h1>
          <p className="mt-4.5 max-w-[52ch] text-lg leading-normal text-balance text-muted">{t.lead}</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3 max-sm:w-full">
            <ButtonLink look="primary" href={download.href} className="max-sm:w-full">
              {download.label}
            </ButtonLink>
            <Button onClick={() => setTour(true)} aria-haspopup="dialog" className="needs-js bg-panel max-sm:w-full">
              <Icon name="play" />
              {t.tour}
            </Button>
          </div>
          <p className="mt-3 text-base text-muted">
            {download.meta}. {t.freeOpen}
          </p>
        </div>
      </div>
      <div className="wrap">
        <Workspace />
      </div>
      <Dialog label={t.tourTitle} open={tour} onClose={() => setTour(false)} className="w-[min(94vw,1120px)]">
        <video
          className="max-h-[76vh] w-full rounded-lg"
          src={`${base}assets/forktail-tour.mp4`}
          controls
          autoPlay
          muted
          playsInline
        />
      </Dialog>
    </section>
  );
}
