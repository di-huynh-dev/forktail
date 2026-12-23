import { useSite, type Language } from "../lib/site";

const OTHER: Record<Language, { language: Language; name: string; short: string }> = {
  en: { language: "vi", name: "Tiếng Việt", short: "VI" },
  vi: { language: "en", name: "English", short: "EN" },
};

export function LanguageLink() {
  const { base, language, page } = useSite();
  const other = OTHER[language];
  const href = `${base}${other.language === "vi" ? "vi/" : ""}${page === "compare" ? "compare/" : ""}`;
  return (
    <a
      href={href}
      hrefLang={other.language}
      lang={other.language}
      aria-label={other.name}
      onClick={(event) => {
        event.currentTarget.href = href + location.hash;
      }}
      className="grid min-h-11 min-w-11 place-items-center rounded-[10px] border border-transparent px-2.5 whitespace-nowrap no-underline hover:border-line-strong hover:bg-raised"
    >
      <span className="lg:hidden">{other.short}</span>
      <span className="hidden lg:inline">{other.name}</span>
    </a>
  );
}
