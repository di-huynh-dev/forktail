import { test } from "node:test";
import assert from "node:assert/strict";
import {
  composeConflict,
  conflictParts,
  editedConflictText,
  hasConflictMarkers,
  lockfileCommand,
} from "./conflicts.ts";

test("conflict line composition preserves auto-merged context, CRLF and an absent final newline", () => {
  const source =
    "header\r\n<<<<<<< HEAD\r\nours one\r\nours two\r\n=======\r\ntheirs one\r\ntheirs two\r\n>>>>>>> incoming\r\ncontext\r\n<<<<<<< HEAD\r\nlast ours\r\n=======\r\nlast theirs\r\n>>>>>>> incoming\r\nfooter";
  const parts = conflictParts(source);
  assert.equal(parts.filter((part) => part.kind === "conflict").length, 2);
  assert.equal(composeConflict(parts, {}), source);
  const result = composeConflict(parts, { 1: { ours: [0], theirs: [1] }, 3: { ours: [], theirs: [0] } });
  assert.equal(result, "header\r\nours one\r\ntheirs two\r\ncontext\r\nlast theirs\r\nfooter");
  assert.equal(hasConflictMarkers(result, 7), false);
  assert.equal(hasConflictMarkers(composeConflict(parts, { 1: { ours: [0], theirs: [] } }), 7), true);
  assert.equal(editedConflictText("edited\nlast", source), "edited\r\nlast");
  assert.equal(editedConflictText("edited\nlast", "first\nsecond"), "edited\nlast");
});

test("conflict parser handles diff3, custom markers, empty sides and rejects malformed nesting", () => {
  const source = "start\n<<<<<<<<< current\nours\n||||||||| base\nbase\n=========\n>>>>>>>>> incoming\nend\n";
  const parts = conflictParts(source, 9);
  assert.deepEqual(parts[1].ours, ["ours\n"]);
  assert.deepEqual(parts[1].theirs, []);
  assert.equal(composeConflict(parts, { 1: { ours: [], theirs: [] } }), "start\nend\n");
  assert.equal(hasConflictMarkers(source, 9), true);
  assert.equal(conflictParts("<<<<<<< current\n<<<<<<< nested\n=======\nx\n>>>>>>> end\n"), null);
  assert.equal(conflictParts("<<<<<<< current\nunfinished\n"), null);
  assert.deepEqual(conflictParts("ordinary < symbols\n"), [{ kind: "context", text: "ordinary < symbols\n" }]);
});

test("shared context inside Git markers stays once between independently selected conflicting lines", () => {
  const parts = conflictParts(
    "header\n<<<<<<< HEAD\ncurrent first\nContext\ncurrent second\n=======\nincoming first\nContext\nincoming second\n>>>>>>> incoming\nfooter\n",
  );
  assert.equal(parts.filter((part) => part.kind === "conflict").length, 2);
  assert.equal(
    composeConflict(parts, { 1: { ours: [], theirs: [0] }, 3: { ours: [0], theirs: [] } }),
    "header\nincoming first\nContext\ncurrent second\nfooter\n",
  );
});

test("lockfiles are recognized by name in any folder and suggest the command that regenerates them", () => {
  assert.equal(lockfileCommand("pnpm-lock.yaml"), "pnpm install");
  assert.equal(lockfileCommand("apps/web/package-lock.json"), "npm install");
  assert.equal(lockfileCommand("src-tauri/Cargo.lock"), "cargo check");
  assert.equal(lockfileCommand("docs/pnpm-lock.yaml.md"), null);
  assert.equal(lockfileCommand("src/conflicts.ts"), null);
});
