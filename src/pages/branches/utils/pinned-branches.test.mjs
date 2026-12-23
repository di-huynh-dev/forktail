import test from "node:test";
import assert from "node:assert/strict";
import { movePins, pinnedRows, readPins, renamePin, togglePin } from "./pinned-branches.ts";

const local = "refs/heads/dev";
const remote = "refs/remotes/origin/dev";

test("a local branch and its remote one are pinned apart, newest first", () => {
  let pins = togglePin(togglePin({}, "/a/.git", local), "/a/.git", remote);
  assert.deepEqual(pins, { "/a/.git": [remote, local] });
  pins = togglePin(pins, "/b/.git", local);
  pins = togglePin(pins, "/a/.git", remote);
  assert.deepEqual(pins, { "/a/.git": [local], "/b/.git": [local] });
  assert.deepEqual(togglePin(pins, "/a/.git", local), { "/b/.git": [local] });
});

test("renaming moves the pin in place and never leaves two", () => {
  const pins = { "/a": [remote, local, "refs/heads/main"] };
  assert.deepEqual(renamePin(pins, "/a", "dev", "develop"), {
    "/a": [remote, "refs/heads/develop", "refs/heads/main"],
  });
  assert.deepEqual(renamePin(pins, "/a", "dev", "main"), { "/a": [remote, "refs/heads/main"] });
  assert.equal(renamePin(pins, "/a", "other", "x"), pins);
  assert.equal(renamePin(pins, "/b", "dev", "x"), pins);
});

test("a pin whose branch is gone is reported, never matched to another branch", () => {
  const refs = [
    { kind: "local", name: "develop", target: "1" },
    { kind: "remote", name: "origin/dev", target: "1" },
  ];
  assert.deepEqual(pinnedRows([local, remote], refs), [
    { ref: local, kind: "local", name: "dev", reference: null },
    { ref: remote, kind: "remote", name: "origin/dev", reference: refs[1] },
  ]);
});

test("a moved project keeps its pins, and damaged storage is ignored", () => {
  assert.deepEqual(movePins({ "/old/a/.git": [local], "/old/ab/.git": [remote] }, "/old/a", "/new/a"), {
    "/new/a/.git": [local],
    "/old/ab/.git": [remote],
  });
  assert.deepEqual(movePins({ "C:/old/a/.git": [local] }, "C:\\old\\a", "D:\\a"), { "D:/a/.git": [local] });
  assert.deepEqual(readPins("{"), {});
  assert.deepEqual(readPins('{"/a":["refs/heads/x",3,"refs/tags/v1","refs/heads/x"],"/b":"x"}'), {
    "/a": ["refs/heads/x"],
  });
});
