import { test } from "node:test";
import assert from "node:assert/strict";
import { openTarget, readRequest } from "./request-number.ts";

const iid = (text) => readRequest(text)?.iid ?? null;
const project = (path, url) => ({ path, name: path, url });
const shop = project("/work/shop", "https://git.acme.example/acme/shop");
const pay = project("/work/pay", "https://github.com/acme/pay");

test("a number is read with or without its sign", () => {
  for (const text of ["128", "!128", "#128", "  128 ", "!0128"]) assert.equal(iid(text), 128, text);
});

test("a link gives the number and the page of its project", () => {
  const page = "https://git.acme.example/acme/shop";
  for (const end of ["/-/merge_requests/128", "/merge_requests/128", "/-/merge_requests/128/diffs?tab=1#note_9"])
    assert.deepEqual(readRequest(page + end), { iid: 128, page });
  assert.deepEqual(readRequest("https://github.com/acme/pay/pull/7/files"), {
    iid: 7,
    page: "https://github.com/acme/pay",
  });
});

test("anything else is refused", () => {
  const wrong = ["", " ", "0", "-1", "1.5", "abc", "12a", "2147483648", "https://github.com/acme/pay/issues/7"];
  for (const text of wrong) assert.equal(iid(text), null, text);
  assert.equal(iid("2147483647"), 2147483647);
});

test("a number opens in the chosen project and waits for one when none is chosen", () => {
  assert.deepEqual(openTarget([shop, pay], shop.path, "128"), { project: shop, iid: 128, reason: null });
  assert.deepEqual(openTarget([shop, pay], "", "128"), { project: null, iid: 128, reason: "chooseProject" });
  assert.equal(openTarget([shop, pay], shop.path, "").reason, "invalid");
  assert.equal(openTarget([shop, pay], shop.path, "x").reason, "invalid");
});

test("a link always opens in its own project, never in the chosen one", () => {
  const link = "https://GitHub.com/Acme/Pay/pull/7";
  assert.deepEqual(openTarget([shop, pay], shop.path, link), { project: pay, iid: 7, reason: null });
  const elsewhere = openTarget([shop, pay], shop.path, "https://github.com/acme/other/pull/7");
  assert.deepEqual(elsewhere, { project: null, iid: 7, reason: "otherProject" });
});

test("a project without a known address is never matched by a link", () => {
  assert.equal(openTarget([project("/a", null)], "/a", "https://github.com/acme/pay/pull/7").reason, "otherProject");
});
