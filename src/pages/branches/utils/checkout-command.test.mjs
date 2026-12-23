import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkoutCommand } from "./checkout-command.ts";

const refs = [
  { kind: "local", name: "main", upstream: "origin/main" },
  { kind: "local", name: "login", upstream: "fork/login" },
  { kind: "local", name: "review", upstream: "origin/feature/review" },
  { kind: "remote", name: "origin/main" },
  { kind: "remote", name: "origin/login" },
  { kind: "remote", name: "origin/feature/review" },
  { kind: "remote", name: "origin/feature/new" },
  { kind: "remote", name: "origin/HEAD" },
];
const command = (kind, name, list = refs) =>
  checkoutCommand({ kind, name, remote: kind === "remote" ? name.split("/")[0] : null, refs: list });

test("a local branch is switched to, a remote one gets a tracking branch or its existing one", () => {
  assert.deepEqual(command("local", "main"), { plain: "git switch main" });
  assert.deepEqual(command("remote", "origin/feature/new"), {
    plain: "git switch --create feature/new --track origin/feature/new",
  });
  assert.deepEqual(command("remote", "origin/feature/review"), { plain: "git switch review" });
});

test("a local branch of the same name that tracks something else is never overwritten", () => {
  assert.deepEqual(command("remote", "origin/login"), { taken: "login" });
  const two = [...refs, { kind: "local", name: "again", upstream: "origin/feature/review" }];
  assert.deepEqual(command("remote", "origin/feature/review", two), { taken: "again" });
  assert.equal(command("remote", "origin/HEAD"), null);
  assert.equal(command("local", "gone"), null);
});

test("names with special characters are quoted for each shell, or left out when that is not safe", () => {
  const named = (name) => command("local", name, [{ kind: "local", name }]);
  assert.deepEqual(named("fix/it's-$HOME;rm"), {
    posix: "git switch 'fix/it'\\''s-$HOME;rm'",
    powershell: "git switch 'fix/it''s-$HOME;rm'",
  });
  assert.deepEqual(named('say"hi'), { posix: "git switch 'say\"hi'", powershell: null });
  assert.equal(named("x’y").powershell, "git switch 'x’’y'");
});

test(
  "the command selects the branch in a real clone and nothing else runs",
  { skip: process.platform === "win32" },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), "forktail-switch-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const run = (cwd, line) =>
      execFileSync("/bin/sh", ["-c", line], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const name = "fix/it's-$(touch${IFS}owned)&x";
    const quoted = `'${name.replaceAll("'", "'\\''")}'`;
    run(
      root,
      "git init -q -b main origin && cd origin && git -c user.name=a -c user.email=a@example.test commit -q --allow-empty -m one",
    );
    run(root, `cd origin && git branch ${quoted} && git branch plain && cd .. && git clone -q origin clone`);
    const clone = join(root, "clone");
    const listed = [
      { kind: "local", name: "main", upstream: "origin/main" },
      { kind: "remote", name: `origin/${name}` },
      { kind: "remote", name: "origin/plain" },
    ];
    run(clone, command("remote", `origin/${name}`, listed).posix);
    assert.equal(run(clone, "git branch --show-current"), name);
    assert.equal(run(clone, "git rev-parse --abbrev-ref @{upstream}"), `origin/${name}`);
    run(clone, command("remote", "origin/plain", listed).plain);
    assert.equal(run(clone, "git branch --show-current"), "plain");
    run(clone, command("local", "main", listed).plain);
    assert.equal(run(clone, "git branch --show-current"), "main");
    assert.equal(run(clone, "git status --porcelain"), "");
  },
);
