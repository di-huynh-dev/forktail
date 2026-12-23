import test from "node:test";
import assert from "node:assert/strict";
import { checkGroups, reviewPaths } from "./checklist.ts";

const file = (path, values = {}) => ({
  path,
  originalPath: null,
  status: "added",
  size: 10,
  privateKey: false,
  ...values,
});
const names = (files, largeMb = 5) =>
  checkGroups(files, largeMb).map(({ group, review, files: found }) => [group, review, found.map(({ path }) => path)]);

test("secrets need a review, everything else is only pointed out", () => {
  const files = [
    file(".env"),
    file(".env.example"),
    file("deploy/key.pem", { privateKey: true }),
    file("id_ed25519"),
    file(".github/workflows/ci.yml"),
    file("db/migrations/1.sql"),
    file("package-lock.json"),
    file("src/app.ts"),
  ];
  assert.deepEqual(names(files), [
    ["env", true, [".env"]],
    ["keys", true, ["deploy/key.pem", "id_ed25519"]],
    ["envExample", false, [".env.example"]],
    ["ci", false, [".github/workflows/ci.yml"]],
    ["migrations", false, ["db/migrations/1.sql"]],
    ["lockfiles", false, ["package-lock.json"]],
  ]);
  assert.deepEqual(reviewPaths(files), [".env", "deploy/key.pem", "id_ed25519"]);
  assert.deepEqual(names([file("src/app.ts")]), []);
});

test("removing a secret is good news, renaming it is not", () => {
  assert.deepEqual(names([file(".env", { status: "deleted", size: null })]), [["removed", false, [".env"]]]);
  assert.deepEqual(reviewPaths([file(".env", { status: "deleted" })]), []);
  assert.deepEqual(reviewPaths([file("config/.env", { status: "renamed", originalPath: ".env" })]), ["config/.env"]);
});

test("large files follow the chosen size and can be left out", () => {
  const files = [
    file("a.zip", { size: 5 * 1024 * 1024 }),
    file("b.zip", { size: 5 * 1024 * 1024 - 1 }),
    file("c", { size: null }),
  ];
  assert.deepEqual(names(files), [["large", false, ["a.zip"]]]);
  assert.deepEqual(names(files, 1), [["large", false, ["a.zip", "b.zip"]]]);
  assert.deepEqual(names(files, 0), []);
});
