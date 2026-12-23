import { en } from "./i18n/en";
import { siteFor } from "./lib/site";
import { mount } from "./mount";
import { Home } from "./pages/home";

mount(<Home site={siteFor("en", "home", en)} />);
