import { en } from "./i18n/en";
import { siteFor } from "./lib/site";
import { mount } from "./mount";
import { Compare } from "./pages/compare";

mount(<Compare site={siteFor("en", "compare", en)} />);
