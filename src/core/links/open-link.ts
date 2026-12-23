import { openUrl } from "@tauri-apps/plugin-opener";
import { createLinkOpener, type Link } from "./opener";

export const links = createLinkOpener((url) => openUrl(url));

export const openLink = (link: Link) => void links.open(link);
