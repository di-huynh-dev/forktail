import { useEffect, useState, type PointerEvent } from "react";
import { REPO_URL, useSite } from "../lib/site";
import { ButtonLink } from "./button";
import { LanguageLink } from "./language-link";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

function flyAgain(event: PointerEvent<HTMLElement>) {
  for (const flight of event.currentTarget.querySelector(".logo-bird")?.getAnimations() ?? []) {
    if (flight.playState === "finished") flight.play();
  }
}

export function Header() {
  const { home, page, t } = useSite();
  const at = (id: string) => (page === "home" ? `#${id}` : `${home}#${id}`);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 12);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);

  const link = "rounded-lg py-2.5 no-underline hover:underline aria-[current]:underline md:px-2 lg:px-3";
  return (
    <header
      className={`relative z-20 border-b transition-[background-color,border-color] duration-300 md:sticky md:top-0 ${
        scrolled ? "border-line bg-page md:bg-page/85 md:backdrop-blur-lg" : "border-transparent"
      }`}
    >
      <div className="wrap flex flex-wrap items-center gap-x-1 pt-3.5 sm:gap-x-3 pb-1.5 md:min-h-18 md:py-0">
        <a href={home} onPointerEnter={flyAgain} className="mr-auto flex min-h-11 items-center">
          <Logo />
        </a>
        <nav
          aria-label={t.nav.primary}
          className="order-3 flex w-full max-w-85 justify-between md:order-none md:w-auto md:max-w-none"
        >
          <a className={link} href={at("features")}>
            {t.nav.features}
          </a>
          <a
            className={link}
            href={page === "home" ? "./compare/" : "./"}
            aria-current={page === "compare" ? "page" : undefined}
          >
            {t.nav.compare}
          </a>
          <a className={link} href={at("faq")}>
            {t.nav.faq}
          </a>
          <a className={link} href={REPO_URL} rel="noopener">
            GitHub
          </a>
        </nav>
        <LanguageLink />
        <ThemeToggle />
        <ButtonLink look="primary" size="sm" className="max-[379px]:hidden" href={at("download")}>
          {t.nav.download}
        </ButtonLink>
      </div>
    </header>
  );
}
