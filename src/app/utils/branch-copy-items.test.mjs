import test from "node:test";
import assert from "node:assert/strict";
import { branchCopyItems } from "./branch-copy-items.ts";

const t = (key, values = {}) => [key.split(".").pop(), ...Object.values(values)].join(" ");
const items = (command) => {
  const copied = [];
  return { copied, list: branchCopyItems({ name: "origin/x", command, t, copy: (...value) => copied.push(value) }) };
};

test("the menu shows the command it copies, next to the plain name", () => {
  const { copied, list } = items({ plain: "git switch x" });
  assert.deepEqual(
    list.map(({ text }) => text),
    ["copyReferenceName", "copyCheckoutCommand git switch x"],
  );
  list.forEach((item) => item.action());
  assert.deepEqual(copied, [
    ["origin/x", "referenceCopied"],
    ["git switch x", "commandCopied"],
  ]);
});

test("a name that needs quotes asks for the shell instead of guessing it", () => {
  const { copied, list } = items({ posix: "git switch 'a b'", powershell: null });
  assert.equal(list[1].action, undefined);
  assert.deepEqual(
    list[1].items.map(({ text }) => text),
    ["shellCommand bash / zsh / fish git switch 'a b'"],
  );
  list[1].items[0].action();
  assert.deepEqual(copied, [["git switch 'a b'", "commandCopied"]]);
  assert.equal(items({ posix: "a", powershell: "b" }).list[1].items.length, 2);
});

test("an unclear local branch leaves only the name, with the reason", () => {
  const { list } = items({ taken: "x" });
  assert.deepEqual(list[1], { id: "copy-checkout", text: "checkoutCommandTaken x", enabled: false });
  assert.equal(items(null).list.length, 1);
});
