import { vi } from "./i18n/vi";
import { siteFor } from "./lib/site";
import { mount } from "./mount";
import { Compare } from "./pages/compare";

mount(<Compare site={siteFor("vi", "compare", vi)} />);
