import { createContext, use } from "react";
import type { Copy } from "../i18n/copy";

export const REPO_URL = "https://github.com/di-huynh-dev/forktail";

export type Language = "en" | "vi";
export type PageName = "home" | "compare";
export type Site = { language: Language; page: PageName; base: string; home: string; t: Copy };

export function siteFor(language: Language, page: PageName, t: Copy): Site {
  const home = page === "home" ? "./" : "../";
  const base = language === "en" ? home : page === "home" ? "../" : "../../";
  return { language, page, base, home, t };
}

export const SiteContext = createContext<Site | null>(null);

export function useSite() {
  const site = use(SiteContext);
  if (!site) throw new Error("useSite needs a Page around it");
  return site;
}
