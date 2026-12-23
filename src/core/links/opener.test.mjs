import test from "node:test";
import assert from "node:assert/strict";
import { createLinkOpener } from "./opener.ts";

const instance = "https://gitlab.example/";
const link = { provider: "gitlab", url: "https://gitlab.example/acme/shop/-/merge_requests/4", instance };

test("a trusted address goes to the browser without a notice", async () => {
  const opened = [];
  const links = createLinkOpener(async (url) => void opened.push(url));
  await links.open(link);
  assert.deepEqual(opened, [link.url]);
  assert.equal(links.current(), null);
});

test("an untrusted address never reaches the browser and leaves a single notice", async () => {
  const opened = [];
  let shown = 0;
  const links = createLinkOpener(async (url) => void opened.push(url));
  links.subscribe(() => shown++);
  const bad = { ...link, url: "https://evil.test/x" };
  await Promise.all([links.open(bad), links.open(bad), links.open(bad)]);
  assert.deepEqual(opened, []);
  assert.equal(links.current().kind, "untrusted");
  assert.equal(shown, 1);
});

test("a browser that doesn't start keeps the address, and trying again can succeed", async () => {
  let works = false;
  const opened = [];
  const links = createLinkOpener(async (url) => {
    opened.push(url);
    if (!works) throw new Error("no browser");
  });
  await Promise.all([links.open(link), links.open(link)]);
  assert.equal(opened.length, 1);
  assert.deepEqual([links.current().kind, links.current().url], ["browser", link.url]);
  await links.open(link);
  assert.equal(links.current().kind, "browser");
  works = true;
  await links.open(link);
  assert.equal(links.current(), null);
  assert.equal(opened.length, 3);
});

test("dismissing removes the notice", async () => {
  const links = createLinkOpener(async () => {});
  await links.open({ ...link, url: null });
  assert.equal(links.current().kind, "project");
  links.dismiss();
  assert.equal(links.current(), null);
});
