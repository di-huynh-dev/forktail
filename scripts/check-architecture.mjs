import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src"));
const allowed = {
  app: ["app", "pages", "core", "libs", "assets"],
  pages: ["core", "libs", "assets"],
  core: ["core", "libs", "assets"],
  libs: ["libs"],
};
const externalFiles = new Set(["src-tauri/tauri.conf.json"]);
const importPattern = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"'\n]+)["']/g;

const posix = (value) => value.split(path.sep).join("/");
const files = readdirSync(root, { recursive: true })
  .map((file) => posix(String(file)))
  .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".d.ts"));
const known = new Set(files);
const layerOf = (file) => (file.includes("/") ? file.split("/")[0] : "app");
const featureOf = (file) => file.split("/").slice(0, 2).join("/");
const graph = new Map();
const problems = [];

for (const file of files) {
  const edges = new Set();
  graph.set(file, edges);
  const source = readFileSync(path.join(root, file), "utf8");
  for (const [, specifier] of source.matchAll(importPattern)) {
    if (specifier === "@tauri-apps/api/core" && layerOf(file) !== "libs") {
      problems.push(`${file}: import @tauri-apps/api/core only from libs/tauri`);
    }
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
    const absolute = specifier.startsWith("@/")
      ? path.join(root, specifier.slice(2))
      : path.resolve(root, path.dirname(file), specifier);
    const target = posix(path.relative(root, absolute));
    if (target.startsWith("..")) {
      if (!externalFiles.has(posix(path.relative(path.dirname(root), absolute))))
        problems.push(`${file}: ${specifier} leaves src`);
      continue;
    }
    const resolved = [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`, `${target}/index.tsx`].find(
      (item) => known.has(item),
    );
    if (!resolved && !(existsSync(absolute) && statSync(absolute).isFile()))
      problems.push(`${file}: ${specifier} does not exist`);
    if (resolved) edges.add(resolved);
    const from = layerOf(file);
    const to = layerOf(target);
    const sameFeature = from === "pages" && to === "pages" && featureOf(file) === featureOf(target);
    if (!sameFeature && !allowed[from]?.includes(to)) {
      problems.push(
        from === "pages" && to === "pages"
          ? `${file}: ${specifier} crosses into another feature; move the shared part to core`
          : `${file}: ${from} must not import ${to} (${specifier})`,
      );
    }
  }
}

const state = new Map();
const trail = [];
function visit(file) {
  state.set(file, "open");
  trail.push(file);
  for (const next of graph.get(file)) {
    if (state.get(next) === "open")
      problems.push(`import cycle: ${[...trail.slice(trail.indexOf(next)), next].join(" -> ")}`);
    else if (!state.has(next)) visit(next);
  }
  trail.pop();
  state.set(file, "done");
}
for (const file of files) if (!state.has(file)) visit(file);

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} architecture problem(s) in ${files.length} files`);
  process.exit(1);
}
console.log(`Architecture OK: ${files.length} files, no forbidden imports, no cycles`);
