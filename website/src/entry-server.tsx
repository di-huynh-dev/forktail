import { StrictMode, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { en } from "./i18n/en";
import { vi } from "./i18n/vi";
import { siteFor } from "./lib/site";
import { Compare } from "./pages/compare";
import { Home } from "./pages/home";

const render = (page: ReactNode) => renderToString(<StrictMode>{page}</StrictMode>);

export const pages: Record<string, () => string> = {
  "index.html": () => render(<Home site={siteFor("en", "home", en)} />),
  "compare/index.html": () => render(<Compare site={siteFor("en", "compare", en)} />),
  "vi/index.html": () => render(<Home site={siteFor("vi", "home", vi)} />),
  "vi/compare/index.html": () => render(<Compare site={siteFor("vi", "compare", vi)} />),
};
