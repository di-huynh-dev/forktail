#!/usr/bin/env node
// Captures reproducible English showcase screenshots (Dark & Light) of the real Forktail UI
// and generates the 1200x630 OpenGraph / GitHub Social Preview banner.
// Usage: node scripts/capture-showcase.mjs [screens] [crops] [og] [crop name]
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const outDir = join(root, "website", "assets", "screenshots");
const assetsDir = join(root, "website", "assets");
mkdirSync(outDir, { recursive: true });

const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PORT = 4179;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const SCREENS = ["workspace", "environments", "graph", "staging", "workflows", "conflict", "gitlab"];
const CROPS = {
  pull: { width: 1100, height: 720, select: [".pull-dialog"] },
  "pull-phone": { scene: "pull", width: 420, height: 760, select: [".pull-dialog"] },
  graph: { width: 1280, height: 640, select: [".history-panel"] },
  staging: { width: 1440, height: 780, select: [".diff-panel", ".changes-panel"] },
  review: { width: 1040, height: 800, select: [".merge-request-page"] },
  "ai-review": { width: 1040, height: 900, select: [".merge-request-page"] },
  gitlab: { width: 1280, height: 760, select: [".pipeline-detail"] },
  conflict: { width: 1440, height: 860, select: [".merge-view"] },
};
const LANGUAGES = [
  { language: "en", mark: "" },
  { language: "vi", mark: "-vi" },
];
const THEMES = [
  { id: "forktail", suffix: "dark" },
  { id: "github-light", suffix: "light" },
];

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for Vite dev server at ${url}`);
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function capture(url, { width, height, scale = 2, select = null, ready = "true", files }) {
  const profile = mkdtempSync(join(tmpdir(), "forktail-capture-"));
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--hide-scrollbars",
      "--no-first-run",
      "--disable-background-networking",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const exited = new Promise((r) => chrome.once("exit", r));
  const limit = setTimeout(() => chrome.kill("SIGKILL"), 40000);
  let socket;
  let quit = () => chrome.kill("SIGKILL");
  try {
    const endpoint = await new Promise((done, fail) => {
      let output = "";
      chrome.stderr.on("data", (chunk) => {
        output += chunk;
        const found = output.match(/ws:\/\/\S+/);
        if (found) done(found[0]);
      });
      chrome.once("exit", () => fail(new Error(`Chrome closed before it was ready: ${output}`)));
    });
    socket = new WebSocket(endpoint);
    const waiting = new Map();
    await new Promise((done, fail) => {
      socket.onopen = done;
      socket.onerror = fail;
    });
    socket.onclose = () => {
      for (const { fail } of waiting.values()) fail(new Error(`Chrome closed while capturing ${url}`));
    };
    socket.onmessage = ({ data }) => {
      const { id, result, error } = JSON.parse(data);
      const call = waiting.get(id);
      if (!call) return;
      waiting.delete(id);
      if (error) call.fail(new Error(error.message));
      else call.done(result);
    };
    let calls = 0;
    const send = (method, params = {}, sessionId) =>
      new Promise((done, fail) => {
        calls += 1;
        waiting.set(calls, { done, fail });
        socket.send(JSON.stringify({ id: calls, method, params, sessionId }));
      });
    quit = () => {
      send("Browser.close").catch(() => {});
      return Promise.race([exited, pause(3000)]);
    };
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    const evaluate = async (expression) =>
      (await page("Runtime.evaluate", { expression, returnByValue: true })).result.value;
    await page("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
    await page("Page.navigate", { url });
    while (!(await evaluate(`location.href !== "about:blank" && document.readyState === "complete" && !!(${ready})`)))
      await pause(100);
    await pause(600);
    const clip =
      select &&
      (await evaluate(`(() => {
      const boxes = ${JSON.stringify(select)}.map((name) => document.querySelector(name)?.getBoundingClientRect());
      if (boxes.some((box) => !box)) return null;
      const x = Math.min(...boxes.map((box) => box.left));
      const y = Math.min(...boxes.map((box) => box.top));
      return {
        x, y, scale: 1,
        width: Math.max(...boxes.map((box) => box.right)) - x,
        height: Math.max(...boxes.map((box) => box.bottom)) - y,
      };
    })()`));
    if (select && !clip) throw new Error(`Nothing to crop at ${url}`);
    for (const { path, ...format } of files) {
      const { data } = await page("Page.captureScreenshot", { ...format, ...(clip ? { clip } : {}) });
      writeFileSync(path, Buffer.from(data, "base64"));
    }
    return clip;
  } finally {
    clearTimeout(limit);
    await quit();
    chrome.kill("SIGKILL");
    await exited;
    chrome.stderr.destroy();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function webpSize(path) {
  const data = readFileSync(path);
  const kind = data.toString("latin1", 12, 16);
  if (kind === "VP8 ") return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
  if (kind === "VP8X") return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
  const bits = data.readUInt32LE(21);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

async function buildOgImage() {
  const logoSvg = readFileSync(join(root, "public", "forktail.svg"), "utf8");
  const logoDataUri = `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString("base64")}`;
  const graphPngB64 = readFileSync(join(outDir, "graph-dark.png")).toString("base64");
  const fontB64 = readFileSync(join(root, "src", "assets", "fonts", "jetbrains-mono-400.ttf")).toString("base64");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: "JetBrains Mono";
    src: url("data:font/ttf;base64,${fontB64}") format("truetype");
    font-weight: 400;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #1c1c1e;
    color: #ececec;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .frame {
    position: relative;
    width: 1200px;
    height: 630px;
    display: flex;
    align-items: center;
    padding: 64px;
    background:
      radial-gradient(circle at 12% 18%, rgba(233, 162, 59, 0.08), transparent 45%),
      radial-gradient(circle at 26% 86%, rgba(87, 195, 164, 0.08), transparent 45%),
      #1c1c1e;
  }
  .left {
    width: 470px;
    flex-shrink: 0;
    padding-right: 36px;
    display: flex;
    flex-direction: column;
    gap: 24px;
    z-index: 2;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .brand img {
    width: 56px;
    height: 56px;
    border-radius: 13px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  }
  .brand-name {
    font-size: 38px;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #f5f5f7;
  }
  .tagline {
    font-size: 32px;
    line-height: 1.2;
    font-weight: 600;
    letter-spacing: -0.025em;
    color: #ececec;
  }
  .sub {
    font-size: 18px;
    line-height: 1.5;
    color: #98989d;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 4px;
  }
  .pill {
    font-family: "JetBrains Mono", monospace;
    font-size: 13px;
    color: #d1d1d6;
    background: #232325;
    border: 1px solid #38383b;
    border-radius: 6px;
    padding: 6px 10px;
  }
  .lanes {
    display: flex;
    gap: 8px;
    margin-top: 6px;
  }
  .lane-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .right {
    position: absolute;
    right: -48px;
    top: 56px;
    width: 790px;
    height: 528px;
    border-radius: 12px;
    overflow: hidden;
    border: 1px solid #3c3c40;
    box-shadow: 0 28px 64px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.04);
    background: #1c1c1e;
  }
  .right img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: left top;
    display: block;
  }
</style>
</head>
<body>
  <div class="frame">
    <div class="left">
      <div class="brand">
        <img src="${logoDataUri}" alt="Forktail logo" />
        <span class="brand-name">Forktail</span>
      </div>
      <div class="tagline">Git in flight. One desktop workspace for your repositories.</div>
      <div class="sub">Line-level staging, side-by-side conflict resolution, reusable Git workflows, and GitLab pipelines.</div>
      <div class="meta">
        <span class="pill">macOS · Windows · Linux</span>
        <span class="pill">Tauri 2 + Rust</span>
        <span class="pill">GPL-3.0</span>
      </div>
      <div class="lanes" aria-hidden="true">
        <span class="lane-dot" style="background:#e9a23b"></span>
        <span class="lane-dot" style="background:#57c3a4"></span>
        <span class="lane-dot" style="background:#b28cf0"></span>
        <span class="lane-dot" style="background:#ec6e6a"></span>
        <span class="lane-dot" style="background:#5aa9e6"></span>
      </div>
    </div>
    <div class="right">
      <img src="data:image/png;base64,${graphPngB64}" alt="Forktail commit graph" />
    </div>
  </div>
</body>
</html>`;

  const folder = mkdtempSync(join(tmpdir(), "forktail-og-"));
  const source = join(folder, "og.html");
  writeFileSync(source, html, "utf8");
  try {
    await capture(`file://${source}`, {
      width: 1200,
      height: 630,
      scale: 1,
      files: [{ path: join(assetsDir, "og-image.png"), format: "png" }],
    });
    console.log("Generated website/assets/og-image.png");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function main() {
  const viteBin = join(root, "node_modules", "vite", "bin", "vite.js");
  const vite = spawn(process.execPath, [viteBin, "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let viteStderr = "";
  vite.stderr.on("data", (chunk) => {
    viteStderr += chunk.toString();
  });

  try {
    try {
      await waitForServer(`${BASE_URL}/tests/showcase-preview.html`);
    } catch (err) {
      if (viteStderr) console.error(viteStderr);
      throw err;
    }
    const wanted = process.argv.slice(2);
    const includes = (part) => !wanted.length || wanted.includes(part);
    const named = (scene) => !wanted.some((part) => part in CROPS) || wanted.includes(scene);
    const sceneUrl = (scene, theme, language = "en") =>
      `${BASE_URL}/tests/showcase-preview.html?scene=${scene}&theme=${theme}&language=${language}`;
    const sizesPath = join(root, "website", "src", "generated", "shots.json");
    const sizes = existsSync(sizesPath) ? JSON.parse(readFileSync(sizesPath, "utf8")) : {};
    const ready = "document.documentElement.dataset.showcaseReady";
    const jobs = THEMES.flatMap(({ id, suffix }) => [
      ...(includes("screens") ? SCREENS : []).map((scene) => ({
        name: `${scene}-${suffix}.png`,
        url: sceneUrl(scene, id),
        options: {
          width: scene === "workspace" ? 1280 : 1440,
          height: scene === "workspace" ? 580 : 900,
          ready,
          files: [{ path: join(outDir, `${scene}-${suffix}.png`), format: "png" }],
        },
      })),
      ...(includes("crops") || wanted.some((part) => part in CROPS) ? Object.entries(CROPS) : [])
        .filter(([scene]) => named(scene))
        .flatMap(([name, { scene = name, ...crop }]) =>
          LANGUAGES.map(({ language, mark }) => ({
            name: `${name}${mark}-${suffix}.webp`,
            size: `${name}${mark}`,
            url: sceneUrl(scene, id, language),
            options: {
              ...crop,
              ready,
              files: [{ path: join(outDir, `${name}${mark}-${suffix}.webp`), format: "webp", quality: 86 }],
            },
          })),
        ),
    ]);
    const work = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const clip = await capture(job.url, job.options);
        if (job.size) sizes[job.size] = webpSize(job.options.files[0].path);
        console.log(`Captured ${job.name}${clip ? ` ${Math.round(clip.width)}x${Math.round(clip.height)}` : ""}`);
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    const sorted = Object.fromEntries(Object.entries(sizes).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(sizesPath, `${JSON.stringify(sorted, null, 2)}\n`);
    if (includes("og")) await buildOgImage();
    console.log("All showcase assets generated successfully.");
  } finally {
    vite.kill("SIGTERM");
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
