// Run npm ci --prefix scripts/site-motion, then node scripts/site-motion/build.mjs.
import { copyFileSync, mkdirSync } from "node:fs";
const target = new URL("../../website/assets/vendor/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const name of ["gsap.min.js", "ScrollTrigger.min.js"]) {
  copyFileSync(new URL("./node_modules/gsap/dist/" + name, import.meta.url), new URL(name, target));
}
