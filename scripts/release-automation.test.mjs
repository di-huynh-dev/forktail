import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildReleaseBody,
  compareSemver,
  extractReleaseNotes,
  filterPublishedReleases,
  isPrereleaseVersion,
  parseChangelog,
  renderInlineMarkdown,
  renderRecentReleasesHtml,
} from "./changelog.mjs";
import {
  normalizeGitHubReleasePayload,
  renderLegacyRedirectHtml,
  sanitizeGitHubUrl,
  syncWebsite,
  updateJsonLdMetadata,
  updateLlmsTxtWithRelease,
} from "./sync-website-release.mjs";

const SAMPLE_CHANGELOG = `# Changelog\r\n\r\n## [Unreleased]\r\n\r\n## [0.8.0] - 2026-12-25\r\n\r\n### Added\r\n- **New feature**: supports \`foo <script>alert(1)</script>\`, [docs](https://di-huynh-dev.github.io/forktail/) and *emphasis*.\r\n  - Nested sub-bullet kept in raw release notes.\r\n\r\n### Fixed\r\n- Resolve edge case on Windows paths.\r\n\r\n\`\`\`md\r\n## [9.9.9] - 2099-01-01\r\n- Example heading inside a fenced code block.\r\n\`\`\`\r\n\r\n## [0.8.0-rc.1] - 2026-12-22\r\n\r\n### Added\r\n- Release candidate preview.\r\n\r\n## [0.7.8] - 2026-12-20\r\n\r\n### Changed\r\n\r\n## [0.7.7] - 2026-12-18\r\n\r\n### Fixed\r\n- Sign the macOS app bundle with its bundle identifier.\r\n`;

const isSource = (path) => !/[\\/](node_modules|dist|\.ssr)$/.test(path);

function makeFullAssets(version) {
  const base = `https://github.com/di-huynh-dev/forktail/releases/download/v${version}`;
  return [
    {
      name: `Forktail_${version}_aarch64.dmg`,
      browser_download_url: `${base}/Forktail_${version}_aarch64.dmg`,
      size: 5120000,
    },
    { name: `Forktail_${version}_x64.dmg`, browser_download_url: `${base}/Forktail_${version}_x64.dmg`, size: 5510000 },
    {
      name: `Forktail_${version}_x64-setup.exe`,
      browser_download_url: `${base}/Forktail_${version}_x64-setup.exe`,
      size: 4050000,
    },
    {
      name: `Forktail_${version}_x64_en-US.msi`,
      browser_download_url: `${base}/Forktail_${version}_x64_en-US.msi`,
      size: 5410000,
    },
    {
      name: `Forktail_${version}_amd64.deb`,
      browser_download_url: `${base}/Forktail_${version}_amd64.deb`,
      size: 6120000,
    },
    {
      name: `Forktail-${version}-1.x86_64.rpm`,
      browser_download_url: `${base}/Forktail-${version}-1.x86_64.rpm`,
      size: 6150000,
    },
    {
      name: `Forktail_${version}_amd64.AppImage`,
      browser_download_url: `${base}/Forktail_${version}_amd64.AppImage`,
      size: 84500000,
    },
  ];
}

test("parseChangelog handles CRLF, skips Unreleased, ignores fenced headings, and parses prereleases", () => {
  const releases = parseChangelog(SAMPLE_CHANGELOG);
  assert.deepEqual(
    releases.map((r) => r.version),
    ["0.8.0", "0.8.0-rc.1", "0.7.8", "0.7.7"],
  );
  assert.equal(releases[0].date, "2026-12-25");
  assert.ok(releases[0].rawBody.includes("Nested sub-bullet kept in raw release notes."));
  // Top-level bullets only in card sections
  assert.equal(releases[0].sections[0].items.length, 1);
  // Heading-only release (0.7.8) has 0 populated sections and is skipped by card renderer
  assert.equal(releases[2].sections.length, 0);
  const cardsHtml = renderRecentReleasesHtml(releases, { limit: 4 });
  assert.ok(!cardsHtml.includes(">v0.7.8<"));
});

test("compareSemver, isPrereleaseVersion, and filterPublishedReleases exclude unpublished entries", () => {
  assert.equal(compareSemver("0.8.0-rc.1", "0.8.0"), -1);
  assert.equal(compareSemver("0.8.0", "0.8.0-rc.1"), 1);
  assert.equal(compareSemver("0.7.7", "0.7.7"), 0);
  assert.equal(isPrereleaseVersion("0.8.0-rc.1"), true);
  assert.equal(isPrereleaseVersion("0.8.0"), false);

  const releases = parseChangelog(SAMPLE_CHANGELOG);
  const publishedAt077 = filterPublishedReleases(releases, "0.7.7");
  assert.deepEqual(
    publishedAt077.map((r) => r.version),
    ["0.7.7"],
  );

  const publishedAtRc = filterPublishedReleases(releases, "0.8.0-rc.1");
  assert.deepEqual(
    publishedAtRc.map((r) => r.version),
    ["0.8.0-rc.1", "0.7.8", "0.7.7"],
  );
});

test("renderInlineMarkdown escapes HTML and renders safe HTTPS links, code, bold, and italic", () => {
  const html = renderInlineMarkdown(
    "**Bold** and `<b>code</b>` with [site](https://di-huynh-dev.github.io/forktail/) and [bad](javascript:alert(1)) & *italic* <script>x</script>",
  );
  assert.ok(html.includes("<strong>Bold</strong>"));
  assert.ok(html.includes("<code>&lt;b&gt;code&lt;/b&gt;</code>"));
  assert.ok(html.includes('<a href="https://di-huynh-dev.github.io/forktail/" rel="noopener">site</a>'));
  assert.ok(!html.includes('javascript:alert(1)"'));
  assert.ok(html.includes("<em>italic</em>"));
  assert.ok(html.includes("&lt;script&gt;x&lt;/script&gt;"));
});

test("extractReleaseNotes and buildReleaseBody embed matching changelog entries and fall back cleanly", () => {
  const notes = extractReleaseNotes(SAMPLE_CHANGELOG, "v0.8.0");
  assert.ok(notes?.includes("### Added"));
  assert.equal(extractReleaseNotes(SAMPLE_CHANGELOG, "9.9.9"), null);

  const bodyFound = buildReleaseBody(SAMPLE_CHANGELOG, "0.8.0");
  assert.ok(bodyFound.includes("Resolve edge case on Windows paths."));
  assert.ok(bodyFound.includes("Nested sub-bullet kept in raw release notes."));
  assert.ok(bodyFound.includes("Open Anyway"));

  const bodyMissing = buildReleaseBody(SAMPLE_CHANGELOG, "9.9.9");
  assert.ok(bodyMissing.includes("See [CHANGELOG.md]"));
});

test("updateJsonLdMetadata resists $& / $1 / HTML metacharacters and rejects non-GitHub URLs", () => {
  const html = readFileSync("website/index.html", "utf8");
  const tricky = normalizeGitHubReleasePayload({
    tag_name: "v1.0.0-$&-$1-<img src=x>",
    html_url: "javascript:alert(1)",
    assets: [],
  });
  assert.equal(
    sanitizeGitHubUrl("https://evil.example/a.dmg"),
    "https://github.com/di-huynh-dev/forktail/releases/latest",
  );

  const once = updateJsonLdMetadata(html, tricky);
  assert.equal(updateJsonLdMetadata(once, tricky), once);
  assert.ok(!once.includes("<img src=x>"));
  assert.ok(!once.includes("javascript:alert(1)"));
  assert.ok(once.includes('"softwareVersion": "1.0.0-$\\u0026-$1-\\u003cimg src=x\\u003e"'));
});

test("normalizeGitHubReleasePayload finds all 7 installers", () => {
  const payload = normalizeGitHubReleasePayload({
    tag_name: "v0.9.0",
    html_url: "https://github.com/di-huynh-dev/forktail/releases/tag/v0.9.0",
    assets: makeFullAssets("0.9.0"),
  });
  assert.equal(payload.matched, 7);
  assert.deepEqual(
    Object.values(payload.assets).map(({ name }) => name),
    [
      "Forktail_0.9.0_aarch64.dmg",
      "Forktail_0.9.0_x64.dmg",
      "Forktail_0.9.0_x64-setup.exe",
      "Forktail_0.9.0_x64_en-US.msi",
      "Forktail_0.9.0_amd64.deb",
      "Forktail-0.9.0-1.x86_64.rpm",
      "Forktail_0.9.0_amd64.AppImage",
    ],
  );
});

test("syncWebsite handles 0, 1, and 7 assets, filters unpublished changelog entries, and rewrites custom base URLs", () => {
  const tmp = mkdtempSync(join(tmpdir(), "forktail-sync-test-"));
  try {
    cpSync("website", join(tmp, "website"), { recursive: true, filter: isSource });
    writeFileSync(join(tmp, "CHANGELOG.md"), SAMPLE_CHANGELOG, "utf8");

    writeFileSync(join(tmp, "website", "release-fallback.json"), "null");
    assert.equal(syncWebsite({ rootDir: tmp }).release, null);
    syncWebsite({
      rootDir: tmp,
      releasePayload: {
        tag_name: "v0.7.7",
        html_url: "https://github.com/di-huynh-dev/forktail/releases/tag/v0.7.7",
        assets: makeFullAssets("0.7.7"),
      },
    });
    // 1. Zero matching assets keeps existing v0.7.7 fallback and filters out unpublished 0.8.0 from cards
    const r0 = syncWebsite({
      rootDir: tmp,
      releasePayload: {
        tag_name: "v0.9.0",
        html_url: "https://github.com/di-huynh-dev/forktail/releases/tag/v0.9.0",
        assets: [],
      },
    });
    assert.equal(r0.release.tag, "v0.7.7");
    const readNotes = () => readFileSync(join(tmp, "website", "src", "generated", "recent-releases.html"), "utf8");
    const readRelease = () => JSON.parse(readFileSync(join(tmp, "website", "release-fallback.json"), "utf8"));
    assert.ok(!readNotes().includes(">v0.8.0<"));
    assert.ok(readNotes().includes(">v0.7.7<"));
    assert.equal(readRelease().tag, "v0.7.7");

    // 2. One matching asset updates fallback, directs the other 6 to release page, and rewrites custom base URL
    const r1 = syncWebsite({
      rootDir: tmp,
      releasePayload: {
        tag_name: "v0.8.0",
        html_url: "https://github.com/di-huynh-dev/forktail/releases/tag/v0.8.0",
        assets: [makeFullAssets("0.8.0")[0]],
      },
      baseUrl: "https://forktail.app/",
    });
    assert.equal(r1.release.matched, 1);
    assert.equal(r1.release.missingKeys.length, 6);
    const enCustom = readFileSync(join(tmp, "website", "index.html"), "utf8");
    const oldItalianHome = readFileSync(join(tmp, "website", "it", "index.html"), "utf8");
    const robots = readFileSync(join(tmp, "website", "robots.txt"), "utf8");
    const sitemap = readFileSync(join(tmp, "website", "sitemap.xml"), "utf8");
    assert.ok(enCustom.includes('href="https://forktail.app/"'));
    assert.ok(oldItalianHome.includes('<link rel="canonical" href="https://forktail.app/" />'));
    assert.ok(oldItalianHome.includes('content="0; url=../"'));
    assert.ok(robots.includes("https://forktail.app/sitemap.xml"));
    assert.ok(sitemap.includes("https://forktail.app/compare/"));
    assert.ok(!sitemap.includes("/it/"));
    assert.equal(Object.values(readRelease().assets).filter(({ available }) => available).length, 1);
    assert.ok(readNotes().includes(">v0.8.0<"));

    // 3. Full 7 assets marks every card as available
    const r7 = syncWebsite({
      rootDir: tmp,
      releasePayload: {
        tag_name: "v0.8.0",
        published_at: "2027-02-01T12:00:00Z",
        html_url: "https://github.com/di-huynh-dev/forktail/releases/tag/v0.8.0",
        assets: makeFullAssets("0.8.0"),
      },
    });
    assert.equal(r7.release.matched, 7);
    assert.equal(r7.release.missingKeys.length, 0);
    assert.equal(r7.legacyRedirectsEmitted, 0);
    const enFull = readFileSync(join(tmp, "website", "index.html"), "utf8");
    assert.ok(Object.values(readRelease().assets).every(({ available }) => available));
    assert.ok(enFull.includes('"softwareVersion": "0.8.0"'));
    assert.ok(enFull.includes('"dateModified": "2027-02-01"'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("syncWebsite deploys cleanly to org root https://di-huynh-dev.github.io with legacy /forktail/ redirects", () => {
  const tmp = mkdtempSync(join(tmpdir(), "forktail-root-sync-test-"));
  try {
    cpSync("website", join(tmp, "website"), { recursive: true, filter: isSource });
    writeFileSync(join(tmp, "CHANGELOG.md"), SAMPLE_CHANGELOG, "utf8");

    const result = syncWebsite({
      rootDir: tmp,
      releasePayload: {
        tag_name: "v0.8.0",
        published_at: "2027-02-01T12:00:00Z",
        html_url: "https://github.com/di-huynh-dev/forktail/releases/tag/v0.8.0",
        assets: makeFullAssets("0.8.0"),
      },
      baseUrl: "https://di-huynh-dev.github.io/",
      emitLegacyRedirects: true,
    });

    assert.equal(result.release.matched, 7);
    assert.equal(result.legacyRedirectsEmitted, 4);

    const enFull = readFileSync(join(tmp, "website", "index.html"), "utf8");
    const compareEn = readFileSync(join(tmp, "website", "compare", "index.html"), "utf8");
    const oldItalianCompare = readFileSync(join(tmp, "website", "it", "compare", "index.html"), "utf8");
    const viFull = readFileSync(join(tmp, "website", "vi", "index.html"), "utf8");
    const compareVi = readFileSync(join(tmp, "website", "vi", "compare", "index.html"), "utf8");
    const llms = readFileSync(join(tmp, "website", "llms.txt"), "utf8");
    const robots = readFileSync(join(tmp, "website", "robots.txt"), "utf8");
    const sitemapRoot = readFileSync(join(tmp, "website", "sitemap.xml"), "utf8");
    const legacyEn = readFileSync(join(tmp, "website", "forktail", "index.html"), "utf8");
    const legacyIt = readFileSync(join(tmp, "website", "forktail", "it", "index.html"), "utf8");
    const legacyCompare = readFileSync(join(tmp, "website", "forktail", "compare", "index.html"), "utf8");

    assert.ok(enFull.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/" />'));
    assert.ok(!enFull.includes("https://di-huynh-dev.github.io/forktail"));
    assert.ok(enFull.includes('"softwareVersion": "0.8.0"'));
    assert.ok(enFull.includes('"dateModified": "2027-02-01"'));
    assert.ok(compareEn.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/compare/" />'));
    assert.ok(viFull.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/vi/" />'));
    assert.ok(viFull.includes('"dateModified": "2027-02-01"'));
    assert.ok(compareVi.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/vi/compare/" />'));
    assert.ok(!`${viFull}${compareVi}`.includes("https://di-huynh-dev.github.io/forktail"));
    assert.ok(oldItalianCompare.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/compare/" />'));
    assert.ok(oldItalianCompare.includes('content="0; url=../../compare/"'));
    assert.ok(llms.includes("v0.8.0 (2027-02-01)"));
    assert.ok(llms.includes("Forktail_0.8.0_x64-setup.exe"));
    assert.ok(llms.includes("install.sh | sh"));
    assert.ok(!llms.includes(".dmg"));
    assert.ok(llms.includes("https://di-huynh-dev.github.io/compare/"));
    assert.ok(!llms.includes("https://di-huynh-dev.github.io/forktail"));
    assert.ok(robots.includes("Sitemap: https://di-huynh-dev.github.io/sitemap.xml"));
    assert.ok(sitemapRoot.includes("<lastmod>2027-02-01</lastmod>"));
    assert.ok(sitemapRoot.includes("<loc>https://di-huynh-dev.github.io/compare/</loc>"));
    assert.ok(legacyEn.includes('<meta name="robots" content="noindex, follow" />'));
    assert.ok(legacyEn.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/" />'));
    assert.ok(legacyEn.includes("window.location.search + window.location.hash"));
    assert.ok(legacyIt.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/" />'));
    assert.ok(legacyCompare.includes('<link rel="canonical" href="https://di-huynh-dev.github.io/compare/" />'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("website HTML pages contain valid JSON-LD and a place for the rendered page", () => {
  for (const path of [
    "website/index.html",
    "website/compare/index.html",
    "website/vi/index.html",
    "website/vi/compare/index.html",
  ]) {
    const html = readFileSync(path, "utf8");
    assert.equal(html.split("<!--app-->").length, 2, `${path} needs one <!--app--> mark`);

    const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(ldMatches.length, 1, `${path} should include one JSON-LD block`);
    const parsed = JSON.parse(ldMatches[0][1]);
    assert.equal(parsed["@context"], "https://schema.org");
    assert.ok(Array.isArray(parsed["@graph"]) && parsed["@graph"].length >= 2);
  }
});

test("updateLlmsTxtWithRelease and renderLegacyRedirectHtml are idempotent and escape safely", () => {
  const llms = readFileSync("website/llms.txt", "utf8");
  const payload = normalizeGitHubReleasePayload({
    tag_name: "v0.9.1",
    published_at: "2027-03-10T09:00:00Z",
    html_url: "https://github.com/di-huynh-dev/forktail/releases/tag/v0.9.1",
    assets: makeFullAssets("0.9.1"),
  });
  const once = updateLlmsTxtWithRelease(llms, payload);
  const twice = updateLlmsTxtWithRelease(once, payload);
  assert.equal(once, twice);
  assert.ok(once.includes("v0.9.1 (2027-03-10)"));
  assert.ok(once.includes("Forktail_0.9.1_amd64.AppImage (84.5 MB)"));

  const redirect = renderLegacyRedirectHtml({ targetUrl: "https://di-huynh-dev.github.io/", lang: "en" });
  assert.ok(redirect.includes('http-equiv="refresh" content="0; url=https://di-huynh-dev.github.io/"'));
});
