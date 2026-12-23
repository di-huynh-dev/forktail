#!/usr/bin/env node
// Syncs website/release-fallback.json, website/src/generated/recent-releases.html (from CHANGELOG.md),
// JSON-LD metadata, website/llms.txt and website/sitemap.xml. Run it before `npm run build` in website/.
// Optionally emits legacy /forktail/ redirect stubs when deploying to the organization root (https://di-huynh-dev.github.io).
//
// Usage:
//   node scripts/sync-website-release.mjs
//   node scripts/sync-website-release.mjs --release-json /tmp/latest-release.json --base-url https://di-huynh-dev.github.io --emit-legacy-redirects

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml, filterPublishedReleases, parseChangelog, renderRecentReleasesHtml } from "./changelog.mjs";
import { expectedAssetNames, formatBytes } from "../website/releases.js";

const DEFAULT_BASE_URL = "https://di-huynh-dev.github.io/forktail";
const RELEASES_LATEST_URL = "https://github.com/di-huynh-dev/forktail/releases/latest";
const LLMS_DOWNLOADS_START = "<!-- AUTO:LLMS_DOWNLOADS:START -->";
const LLMS_DOWNLOADS_END = "<!-- AUTO:LLMS_DOWNLOADS:END -->";

const LLMS_MACOS_LINE =
  "- **macOS (Apple Silicon and Intel):** run `curl -fsSL https://raw.githubusercontent.com/di-huynh-dev/forktail/main/install.sh | sh`";

const LLMS_ASSET_LABELS = [
  ["windowsExe", "Windows (x64 NSIS .exe)"],
  ["windowsMsi", "Windows (x64 .msi)"],
  ["linuxDeb", "Linux (Debian/Ubuntu .deb)"],
  ["linuxRpm", "Linux (Fedora/RHEL .rpm)"],
  ["linuxAppImage", "Linux (Portable .AppImage)"],
];

const LEGACY_REDIRECT_ROUTES = [
  { fromRel: join("forktail", "index.html"), toPath: "/" },
  { fromRel: join("forktail", "it", "index.html"), toPath: "/" },
  { fromRel: join("forktail", "compare", "index.html"), toPath: "/compare/" },
  { fromRel: join("forktail", "it", "compare", "index.html"), toPath: "/compare/" },
];

export function sanitizeGitHubUrl(rawUrl, fallback = RELEASES_LATEST_URL) {
  if (typeof rawUrl !== "string") return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:" && parsed.hostname === "github.com") {
      return parsed.href;
    }
  } catch {
    // Fall back safely.
  }
  return fallback;
}

function safeJsonString(value) {
  return JSON.stringify(String(value ?? ""))
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function formatIsoDate(rawDate) {
  if (typeof rawDate !== "string") return null;
  const match = rawDate.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

export function normalizeGitHubReleasePayload(rel) {
  const tag = String(rel.tag_name ?? rel.tag ?? "").trim();
  const version = tag.replace(/^v/i, "");
  if (!tag || !version) {
    throw new Error("Invalid release payload: missing tag_name/tag");
  }
  const defaultReleaseUrl = `https://github.com/di-huynh-dev/forktail/releases/tag/${encodeURIComponent(tag)}`;
  const releaseUrl = sanitizeGitHubUrl(rel.html_url ?? rel.releaseUrl, defaultReleaseUrl);
  const publishedAt = rel.published_at ?? rel.publishedAt ?? null;
  const expected = expectedAssetNames(version);

  const byName = new Map();
  if (Array.isArray(rel.assets)) {
    for (const a of rel.assets) {
      if (a && typeof a.name === "string" && typeof a.browser_download_url === "string") {
        const safeUrl = sanitizeGitHubUrl(a.browser_download_url, "");
        if (safeUrl) {
          byName.set(a.name, { name: a.name, url: safeUrl, size: typeof a.size === "number" ? a.size : null });
        }
      }
    }
  } else if (rel.assets && typeof rel.assets === "object") {
    for (const item of Object.values(rel.assets)) {
      if (item && typeof item.name === "string" && typeof item.url === "string" && item.available !== false) {
        const safeUrl = sanitizeGitHubUrl(item.url, "");
        if (safeUrl) {
          byName.set(item.name, {
            name: item.name,
            url: safeUrl,
            size: typeof item.size === "number" ? item.size : null,
          });
        }
      }
    }
  }

  const assets = {};
  const missingKeys = [];
  let matched = 0;
  for (const [key, filename] of Object.entries(expected)) {
    const found = byName.get(filename);
    if (found) {
      assets[key] = { ...found, available: true };
      matched += 1;
    } else {
      assets[key] = { name: filename, url: releaseUrl, size: null, available: false };
      missingKeys.push(key);
    }
  }

  return { tag, version, publishedAt, releaseUrl, assets, matched, missingKeys };
}

export function updateJsonLdMetadata(html, release) {
  const safeVersionJson = safeJsonString(release.version);
  const safeReleaseUrlJson = safeJsonString(sanitizeGitHubUrl(release.releaseUrl));
  const isoDate = formatIsoDate(release.publishedAt);

  return html.replace(
    /(<script\b[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/gi,
    (_, open, body, close) => {
      let nextBody = body.replace(
        /("softwareVersion"\s*:\s*)"(?:[^"\\]|\\.)*"/g,
        (__, prefix) => `${prefix}${safeVersionJson}`,
      );
      nextBody = nextBody.replace(
        /("releaseNotes"\s*:\s*)"(?:[^"\\]|\\.)*"/g,
        (__, prefix) => `${prefix}${safeReleaseUrlJson}`,
      );
      if (isoDate) {
        const safeDateJson = safeJsonString(isoDate);
        nextBody = nextBody.replace(
          /("dateModified"\s*:\s*)"(?:[^"\\]|\\.)*"/g,
          (__, prefix) => `${prefix}${safeDateJson}`,
        );
      }
      return `${open}${nextBody}${close}`;
    },
  );
}

export function updateLlmsTxtWithRelease(content, release) {
  const isoDate = formatIsoDate(release.publishedAt);
  const versionLabel = isoDate ? `${release.tag} (${isoDate})` : release.tag;
  const safeReleaseUrl = sanitizeGitHubUrl(release.releaseUrl);

  let out = content.replace(
    /(<!-- AUTO:LLMS_VERSION -->)[\s\S]*?(<!-- \/AUTO:LLMS_VERSION -->)/,
    (_, start, end) => `${start}${versionLabel}${end}`,
  );
  out = out.replace(
    /(<!-- AUTO:LLMS_RELEASE_URL -->)[\s\S]*?(<!-- \/AUTO:LLMS_RELEASE_URL -->)/,
    (_, start, end) => `${start}${safeReleaseUrl}${end}`,
  );

  const startPos = out.indexOf(LLMS_DOWNLOADS_START);
  const endPos = out.indexOf(LLMS_DOWNLOADS_END);
  if (startPos !== -1 && endPos !== -1 && endPos > startPos) {
    const lines = [LLMS_MACOS_LINE];
    for (const [key, label] of LLMS_ASSET_LABELS) {
      const asset = release.assets[key];
      if (!asset) continue;
      const url = sanitizeGitHubUrl(asset.url, safeReleaseUrl);
      const sizeSuffix = asset.size ? ` (${formatBytes(asset.size)})` : "";
      lines.push(`- **${label}:** ${url}${sizeSuffix}`);
    }
    const startIdx = startPos + LLMS_DOWNLOADS_START.length;
    out = `${out.slice(0, startIdx)}\n${lines.join("\n")}\n${out.slice(endPos)}`;
  }

  return out;
}

export function renderLegacyRedirectHtml({ targetUrl }) {
  const safeTarget = escapeHtml(targetUrl);
  const jsonTarget = safeJsonString(targetUrl);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Redirecting to Forktail…</title>
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${safeTarget}" />
    <meta http-equiv="refresh" content="0; url=${safeTarget}" />
    <script>
      (function () {
        var target = ${jsonTarget};
        window.location.replace(target + window.location.search + window.location.hash);
      })();
    </script>
  </head>
  <body>
    <p>This page has moved to <a href="${safeTarget}">${safeTarget}</a>.</p>
  </body>
</html>
`;
}

function parseArgs(argv) {
  const args = { releaseJson: null, baseUrl: null, emitLegacyRedirects: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--release-json" && argv[i + 1]) args.releaseJson = argv[++i];
    else if (argv[i] === "--base-url" && argv[i + 1]) args.baseUrl = argv[++i];
    else if (argv[i] === "--emit-legacy-redirects") args.emitLegacyRedirects = true;
  }
  return args;
}

export function syncWebsite({ rootDir, releasePayload = null, baseUrl = null, emitLegacyRedirects = false } = {}) {
  const root = rootDir ?? resolve(fileURLToPath(new URL("..", import.meta.url)));
  const fallbackPath = join(root, "website", "release-fallback.json");
  const changelogPath = join(root, "CHANGELOG.md");

  let release;
  if (releasePayload) {
    const normalized = normalizeGitHubReleasePayload(releasePayload);
    if (normalized.matched > 0) {
      release = normalized;
      const toWrite = {
        tag: release.tag,
        version: release.version,
        publishedAt: release.publishedAt,
        releaseUrl: release.releaseUrl,
        assets: release.assets,
      };
      writeFileSync(fallbackPath, JSON.stringify(toWrite, null, 2) + "\n", "utf8");
    }
  }

  if (!release) {
    const fallbackRaw = JSON.parse(readFileSync(fallbackPath, "utf8"));
    if (!fallbackRaw) return { release: null, recentCount: 0, legacyRedirectsEmitted: 0 };
    release = normalizeGitHubReleasePayload(fallbackRaw);
  }

  const changelogMd = readFileSync(changelogPath, "utf8");
  const allParsed = parseChangelog(changelogMd);
  const publishedChangelog = filterPublishedReleases(allParsed, release.version);

  const normalizedBase = baseUrl ? baseUrl.replace(/\/+$/, "") : "";
  const rewriteBase = (text) =>
    normalizedBase && normalizedBase !== DEFAULT_BASE_URL ? text.replaceAll(DEFAULT_BASE_URL, normalizedBase) : text;

  const recentReleasesHtml = renderRecentReleasesHtml(publishedChangelog, { limit: 4 });
  const generatedDir = join(root, "website", "src", "generated");
  mkdirSync(generatedDir, { recursive: true });
  writeFileSync(join(generatedDir, "recent-releases.html"), `${recentReleasesHtml}\n`, "utf8");

  for (const folder of ["", "compare", "vi", join("vi", "compare")]) {
    const pagePath = join(root, "website", folder, "index.html");
    if (!existsSync(pagePath)) continue;
    const pageHtml = updateJsonLdMetadata(readFileSync(pagePath, "utf8"), release);
    writeFileSync(pagePath, rewriteBase(pageHtml), "utf8");
  }

  for (const relPath of [join("it", "index.html"), join("it", "compare", "index.html")]) {
    const redirectPath = join(root, "website", relPath);
    if (existsSync(redirectPath)) writeFileSync(redirectPath, rewriteBase(readFileSync(redirectPath, "utf8")), "utf8");
  }

  const llmsPath = join(root, "website", "llms.txt");
  if (existsSync(llmsPath)) {
    const llmsContent = readFileSync(llmsPath, "utf8");
    writeFileSync(llmsPath, rewriteBase(updateLlmsTxtWithRelease(llmsContent, release)), "utf8");
  }

  const sitemapPath = join(root, "website", "sitemap.xml");
  if (existsSync(sitemapPath)) {
    let sitemapContent = readFileSync(sitemapPath, "utf8");
    const isoDate = formatIsoDate(release.publishedAt);
    if (isoDate) {
      sitemapContent = sitemapContent.replace(/<lastmod>[^<]*<\/lastmod>/g, () => `<lastmod>${isoDate}</lastmod>`);
    }
    writeFileSync(sitemapPath, rewriteBase(sitemapContent), "utf8");
  }

  const robotsPath = join(root, "website", "robots.txt");
  if (existsSync(robotsPath)) {
    const robotsContent = readFileSync(robotsPath, "utf8");
    writeFileSync(robotsPath, rewriteBase(robotsContent), "utf8");
  }

  let legacyRedirectsEmitted = 0;
  if (emitLegacyRedirects) {
    const targetBase = normalizedBase || "https://di-huynh-dev.github.io";
    for (const route of LEGACY_REDIRECT_ROUTES) {
      const targetUrl = `${targetBase}${route.toPath}`;
      const destPath = join(root, "website", route.fromRel);
      mkdirSync(dirname(destPath), { recursive: true });
      writeFileSync(destPath, renderLegacyRedirectHtml({ targetUrl }), "utf8");
      legacyRedirectsEmitted += 1;
    }
  }

  return {
    release,
    recentCount: Math.min(publishedChangelog.filter((r) => r.sections.some((s) => s.items.length > 0)).length, 4),
    legacyRedirectsEmitted,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { releaseJson, baseUrl, emitLegacyRedirects } = parseArgs(process.argv.slice(2));
  const payload = releaseJson ? JSON.parse(readFileSync(releaseJson, "utf8")) : null;
  const result = syncWebsite({ releasePayload: payload, baseUrl, emitLegacyRedirects });
  if (!result.release) {
    console.log("No published Forktail assets yet. Keeping the source build page.");
    process.exit(0);
  }
  if (result.release.missingKeys.length > 0) {
    console.warn(
      `Warning: release ${result.release.tag} is missing ${result.release.missingKeys.length} installer(s): ${result.release.missingKeys.join(", ")}`,
    );
  }
  const redirectNote =
    result.legacyRedirectsEmitted > 0 ? `, ${result.legacyRedirectsEmitted} legacy /forktail/ redirects` : "";
  console.log(
    `Synced website for ${result.release.tag} (${result.release.matched}/7 assets, ${result.recentCount} recent releases${redirectNote}).`,
  );
}
