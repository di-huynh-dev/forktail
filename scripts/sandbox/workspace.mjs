import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const root = realpathSync(mkdtempSync(join(tmpdir(), "forktail-sandbox-")));
// An empty global config: the user's signing, hooks and templates must not affect the fake history.
export const gitConfig = join(root, ".gitconfig");
writeFileSync(gitConfig, "[commit]\n\tgpgsign = false\n[tag]\n\tgpgsign = false\n");

export const you = ["You (sandbox)", "you@example.invalid"];
export const giulia = ["Giulia Rossi", "giulia@example.invalid"];
export const marco = ["Marco Bianchi", "marco@example.invalid"];
export const sara = ["Sara Conti", "sara@example.invalid"];
export const luca = ["Luca Ferri", "luca@example.invalid"];

const now = Math.floor(Date.now() / 1000);
const commitRule = /^(feat|fix|refactor|docs)\([a-z0-9-]+\): [a-z0-9].*[^.]$|^(chore|docs): [a-z0-9].*[^.]$/;

export function git(cwd, args, author = you, hoursAgo = 0) {
  const date = `@${now - hoursAgo * 3600} +0200`;
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: gitConfig,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: author[0],
      GIT_AUTHOR_EMAIL: author[1],
      GIT_COMMITTER_NAME: author[0],
      GIT_COMMITTER_EMAIL: author[1],
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    },
  }).trim();
}

export function write(cwd, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  }
}

export function commit(cwd, author, hoursAgo, message, files = {}) {
  if (!commitRule.test(message)) throw new Error(`Not a Conventional Commit message: ${message}`);
  write(cwd, files);
  git(cwd, ["add", "--all"], author, hoursAgo);
  git(cwd, ["commit", "--quiet", "-m", message], author, hoursAgo);
}

export function createBranch(cwd, name, ...options) {
  git(cwd, ["switch", "--quiet", "-c", name, ...options]);
}

export function switchTo(cwd, name) {
  git(cwd, ["switch", "--quiet", name]);
}

export function createRemote(path) {
  git(root, ["init", "--quiet", "--bare", "--initial-branch=main", path]);
}

export function createRepository(path) {
  git(root, ["init", "--quiet", "--initial-branch=main", path]);
}

export function setYourIdentity(cwd) {
  for (const [key, value] of [
    ["user.name", you[0]],
    ["user.email", you[1]],
    ["commit.gpgsign", "false"],
    ["tag.gpgsign", "false"],
  ])
    git(cwd, ["config", key, value]);
}

let removed = false;
export function removeWorkspace() {
  if (removed) return;
  removed = true;
  // Only the folder created above is deleted.
  rmSync(root, { recursive: true, force: true });
  console.log("Sandbox deleted.");
}
