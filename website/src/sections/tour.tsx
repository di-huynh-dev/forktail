import { useEffect, useState, type RefObject } from "react";
import { Icon } from "../components/icons";
import { useSite } from "../lib/site";
import { SectionTitle } from "./section";

type Props = { video: RefObject<HTMLVideoElement | null>; onWatch: () => void };

export function Tour({ video, onWatch }: Props) {
  const { base, language, t } = useSite();
  const [covered, setCovered] = useState(false);
  const file = `${base}assets/forktail-tour`;

  useEffect(() => setCovered(video.current!.paused), [video]);

  function uncover() {
    if (covered) video.current!.focus({ preventScroll: true });
    setCovered(false);
  }

  function startOver() {
    if (document.fullscreenElement) void document.exitFullscreen();
    video.current!.load();
    setCovered(true);
  }

  return (
    <section className="pt-[clamp(48px,6vw,80px)]">
      <div className="wrap grid justify-items-center text-center">
        <SectionTitle>{t.tour.title}</SectionTitle>
        <p className="mt-3 max-w-[58ch] text-balance text-muted">{t.tour.text}</p>
        <div id="tour" className="mt-8 w-full max-w-[calc((100svh-112px)*16/9)]">
          <figure className="arrive group relative overflow-hidden rounded-xl border border-line bg-ink shadow-float">
            <video
              ref={video}
              aria-label={t.tour.video}
              src={`${file}.mp4`}
              poster={`${file}.webp`}
              width={1920}
              height={1080}
              preload="none"
              controls={!covered}
              tabIndex={covered ? -1 : undefined}
              playsInline
              onPlay={uncover}
              onEnded={startOver}
              className="block h-auto w-full focus-visible:-outline-offset-4"
            >
              {language === "vi" && (
                <track default kind="subtitles" srcLang="vi" label="Tiếng Việt" src={`${file}.vi.vtt`} />
              )}
            </video>
            {covered && (
              <button
                type="button"
                onClick={onWatch}
                className="absolute inset-0 grid w-full items-end justify-items-center rounded-xl pb-2 font-semibold text-ink focus-visible:-outline-offset-4 sm:pb-[5%]"
              >
                <span className="flex min-h-12 items-center gap-2 rounded-[10px] bg-mint px-5.5 transition-transform duration-150 group-hover:scale-105 group-active:scale-[0.97] max-sm:min-h-9 max-sm:px-4">
                  <Icon name="play" />
                  {t.tour.watch}
                </span>
              </button>
            )}
          </figure>
        </div>
      </div>
    </section>
  );
}
