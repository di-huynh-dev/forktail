// Test mode: `npm run sandbox` opens Forktail on a throwaway repository and deletes it on exit.
// The repository lives in a temporary folder with a local bare "origin": fetch, pull and push work offline,
// and before every fetch or pull a fake teammate publishes a new commit, so there is always something to pull.
// Two more tabs show layout edge cases: a repository with many parallel branches and 200 changed files,
// and one with no commits yet. Another one is a fork with several remotes (origin, upstream, two colleagues). Settings changed in this mode stay in memory (src/app/sandbox.ts).
// The "private" remote of the first repository is served over HTTP with a login (demo / secret),
// so a push or fetch towards it opens the credentials dialog.
// `--no-app` only builds the repositories.
import { spawn } from "node:child_process";
import { basename, join } from "node:path";
import { acmeProjects, buildAcmeProjects } from "./sandbox/acme-projects.mjs";
import { buildFork, fork } from "./sandbox/fork.mjs";
import { buildManyBranches, manyBranches } from "./sandbox/many-branches.mjs";
import { addPrivateRemote, login } from "./sandbox/private-remote.mjs";
import { buildRecipeBook, conflictWorktree, recipeBook } from "./sandbox/recipe-book.mjs";
import { createRepository, removeWorkspace, root } from "./sandbox/workspace.mjs";

const emptyProject = join(root, "empty-project");
const tabs = [
  [
    recipeBook,
    [
      "Changes: stage, unstage or stash the local edits",
      "Fetch: a teammate always has a new commit for you to pull",
      "Stash the local edits, then merge fix/fast-forward into main: fast-forward",
      "Push feature/force-push-accepted: rewritten locally, so a force push is needed and succeeds",
      "Push feature/force-push-refused before fetching: a teammate pushed first, so even a force push is refused",
      `Push to the "private" remote: asks for a login (${login.user} / ${login.password})`,
    ],
  ],
  [conflictWorktree, ["Resolve a merge stopped on four conflicted files"]],
  [manyBranches, ["Browse six parallel branches and 200 new files"]],
  [fork, ["Sync main with upstream, review a colleague's branch, push to your fork"]],
  [emptyProject, ["Make the first commit"]],
];

async function buildSandbox() {
  buildRecipeBook();
  buildManyBranches();
  buildFork();
  createRepository(emptyProject);
  await addPrivateRemote(recipeBook);
  buildAcmeProjects();
}

function printGuide() {
  console.log(`\nForktail sandbox: ${root}\nEach tab is a sample repository. Everything is deleted on exit.\n`);
  for (const [path, ideas] of tabs) console.log(`${basename(path)}\n${ideas.map((idea) => `  - ${idea}\n`).join("")}`);
  console.log(
    `Group "${acmeProjects.name}" in the Workspace\n` +
      "  - Six projects: clean, two commits behind, edited, diverged, stopped on a conflict, moved away\n" +
      "  - Pull projects: only orders-api moves, every other one says why it stays\n",
  );
}

function waitForCtrlC() {
  console.log("Press Ctrl+C to delete the sandbox.");
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      removeWorkspace();
      process.exit(0);
    });
  setInterval(() => {}, 1 << 30);
}

function openApp() {
  const app = spawn("npm", ["run", "tauri", "dev"], {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      VITE_FORKTAIL_SANDBOX: JSON.stringify({ tabs: tabs.map(([path]) => path), groups: [acmeProjects] }),
    },
  });
  // Ctrl+C reaches the app too: clean up once it has exited.
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => app.kill(signal));
  app.on("exit", (code) => {
    removeWorkspace();
    process.exit(code ?? 0);
  });
}

try {
  await buildSandbox();
} catch (error) {
  removeWorkspace();
  throw error;
}
printGuide();
if (process.argv.includes("--no-app")) waitForCtrlC();
else openApp();
