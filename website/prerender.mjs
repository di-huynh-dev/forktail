import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pages } from "./.ssr/entry-server.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const dist = join(root, "dist");
const MARK = "<!--app-->";

for (const [file, render] of Object.entries(pages)) {
  const path = join(dist, file);
  const html = readFileSync(path, "utf8");
  if (html.split(MARK).length !== 2) throw new Error(`${file} needs one ${MARK}`);
  writeFileSync(
    path,
    html.replace(MARK, () => render()),
  );
}

for (const name of ["assets", "it", "forktail", "llms.txt", "robots.txt", "sitemap.xml"]) {
  if (!existsSync(join(root, name))) continue;
  cpSync(join(root, name), join(dist, name), {
    recursive: true,
    filter: (source) => !source.endsWith(".woff2"),
  });
}
rmSync(join(root, ".ssr"), { recursive: true });
console.log(`Prerendered ${Object.keys(pages).length} pages`);
