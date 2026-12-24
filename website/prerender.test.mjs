import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("./dist/", import.meta.url));
const release = JSON.parse(readFileSync(new URL("./release-fallback.json", import.meta.url), "utf8"));
const read = (file) => readFileSync(join(dist, file), "utf8");
const text = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replaceAll("&amp;", "&")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ");

const installers = Object.entries(release.assets)
  .filter(([key]) => !key.startsWith("macos"))
  .map(([, asset]) => asset);
const homes = { "index.html": "See which repos need you today.", "vi/index.html": "Biết ngay repo nào đang cần bạn." };
const pages = [...Object.keys(homes), "compare/index.html", "vi/compare/index.html"];
const structuredData = (file, type) => {
  const [, json] = read(file).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  return JSON.parse(json)["@graph"].find((item) => item["@type"] === type);
};

test("both home pages ship every download link without JavaScript", () => {
  for (const [file, headline] of Object.entries(homes)) {
    const html = read(file);
    assert.ok(html.includes("install.sh | sh"), file);
    assert.ok(!html.includes(".dmg"), `${file} offers a macOS file`);
    for (const { name, url } of installers) {
      assert.ok(html.includes(`href="${url}"`), `${file}: ${url}`);
      assert.ok(html.includes(name), `${file}: ${name}`);
    }
    assert.ok(html.includes(headline), file);
  }
});

test("every page names its language and both translations", () => {
  for (const file of pages) {
    const html = read(file);
    assert.ok(html.includes(`<html lang="${file.startsWith("vi/") ? "vi" : "en"}">`), file);
    const path = file.replace(/^vi\//, "").replace("index.html", "");
    for (const [language, folder] of Object.entries({ en: "", vi: "vi/", "x-default": "" })) {
      const link = `hreflang="${language}" href="https://di-huynh-dev.github.io/forktail/${folder}${path}"`;
      assert.ok(html.includes(link), `${file}: ${link}`);
    }
  }
});

test("the questions in the page match the ones in its structured data", () => {
  for (const file of Object.keys(homes)) {
    const html = read(file);
    const { mainEntity } = structuredData(file, "FAQPage");
    const body = text(html.split('<div id="root">')[1]);
    assert.equal(mainEntity.length, html.match(/<details class="faq-item group border-t/g).length, file);
    for (const { name, acceptedAnswer } of mainEntity) {
      assert.ok(body.includes(name), name);
      assert.ok(body.includes(acceptedAnswer.text), acceptedAnswer.text);
    }
  }
});

test("the tour video works without JavaScript and loads only when someone plays it", () => {
  for (const file of Object.keys(homes)) {
    const html = read(file);
    const [video] = html.match(/<video[\s\S]*?<\/video>/) ?? [""];
    assert.match(video, /\scontrols=""/, file);
    assert.match(video, /\spreload="none"/, file);
    assert.match(video, /\sposter="[^"]+"/, file);
    assert.doesNotMatch(video, /\sautoplay/i, file);
    assert.equal(/\ssrclang="vi"/i.test(video), file.startsWith("vi/"), `${file}: Vietnamese captions`);
    assert.ok(html.includes('href="#tour"'), `${file} has no link to the tour`);
  }
  assert.ok(read("assets/forktail-tour.vi.vtt").startsWith("WEBVTT\n\n"));
});

test("the tour in the structured data matches the page and its files", () => {
  const site = "https://di-huynh-dev.github.io/forktail/";
  for (const file of Object.keys(homes)) {
    const { description, contentUrl, thumbnailUrl } = structuredData(file, "VideoObject");
    const body = text(read(file).split('<div id="root">')[1]);
    assert.ok(body.includes(description), description);
    for (const url of [contentUrl, thumbnailUrl]) {
      assert.ok(url.startsWith(site) && existsSync(join(dist, url.slice(site.length))), `${file}: ${url}`);
    }
  }
});

test("every local link, image and anchor exists", () => {
  for (const file of pages) {
    const html = read(file);
    const links = [...html.matchAll(/\s(?:href|src|srcSet|srcset|poster)="([^"]+)"/g)].map(([, link]) => link);
    for (const link of links.filter((value) => !/^https?:/.test(value))) {
      const [path, id] = link.split("#");
      let target = path ? join(dist, dirname(file), path) : join(dist, file);
      if (target.endsWith("/")) target = join(target, "index.html");
      assert.ok(target.startsWith(dist) && existsSync(target), `${file}: ${link}`);
      if (id) assert.ok(readFileSync(target, "utf8").includes(`id="${id}"`), `${file}: ${link}`);
    }
  }
});
