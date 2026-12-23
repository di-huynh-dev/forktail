import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(`.github/workflows/${name}.yml`, "utf8").replaceAll("\r\n", "\n");
const sharedKeys = (text) => [...text.matchAll(/shared-key: (.+)/g)].map((match) => match[1]);
const matrixValues = (text, key) => [...text.matchAll(new RegExp(`^ +(?:- )?${key}: (.+)$`, "gm"))].map((m) => m[1]);

test("release builds restore the cache that main keeps warm", () => {
  const release = read("release");
  const cache = read("release-cache");
  assert.equal(sharedKeys(release).length, 1);
  assert.deepEqual(sharedKeys(release), sharedKeys(cache));
  assert.match(release, /save-if: false/);
  assert.match(cache, /branches: \[main\]/);
  assert.match(cache, /schedule:/);
  assert.doesNotMatch(cache, /tags:/);
});

test("the warm cache covers the runners and targets that the release builds", () => {
  const release = read("release");
  const cache = read("release-cache");
  for (const key of ["platform", "targets"]) {
    assert.ok(matrixValues(release, key).length > 0, key);
    assert.deepEqual(matrixValues(cache, key), matrixValues(release, key));
  }
});

test("a release asks for one macOS runner and still ships both architectures", () => {
  const release = read("release");
  assert.equal(matrixValues(release, "platform").filter((name) => name.startsWith("macos")).length, 1);
  assert.match(release, /args: --target aarch64-apple-darwin/);
  assert.match(release, /args: --target x86_64-apple-darwin/);
});

test("CI finishes the commit it is testing on main and skips website-only pushes", () => {
  const ci = read("ci");
  assert.match(ci, /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
  assert.match(ci, /push:\n {4}branches: \[main\]\n {4}paths-ignore:\n {6}- "website\/\*\*"/);
  assert.match(ci, /pull_request:\n\n/);
  assert.match(ci, /save-if: \$\{\{ github\.ref == 'refs\/heads\/main' \}\}/);
});
