import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cart, cartWithCoupons, cartWithRounding, readme, recipes, styles } from "./recipe-files.mjs";
import {
  commit,
  createBranch,
  createRemote,
  createRepository,
  git,
  gitConfig,
  giulia,
  luca,
  marco,
  root,
  sara,
  setYourIdentity,
  switchTo,
  write,
  you,
} from "./workspace.mjs";

export const recipeBook = join(root, "recipe-book");
export const conflictWorktree = join(root, "recipe-book-conflict");
const origin = join(root, "origin.git");
const backup = join(root, "backup.git");
const teammate = join(root, "teammate");

const timedRecipes = [
  '{ name: "Carbonara", minutes: 20 }',
  '{ name: "Lasagna", minutes: 90 }',
  '{ name: "Risotto", minutes: 35 }',
];

export function buildRecipeBook() {
  createRemote(origin);
  createRepository(recipeBook);
  setYourIdentity(recipeBook);
  git(recipeBook, ["remote", "add", "origin", origin]);

  addReleasedHistory();
  addFeatureBranches();
  addConflictingBranches();
  pushBranches();
  addTags();
  addForcePushBranches();
  addUnpushedCommits();
  addTeammateCommits();
  stopInsideConflictedMerge();
  addLocalChanges();
  publishTeammateCommitOnEveryFetch();
}

// main with two tags and a merged feature branch.
function addReleasedHistory() {
  commit(recipeBook, giulia, 500, "chore: set up the project", {
    "README.md": readme().replace("\nA recent browser is required.", ""),
    "index.html": '<!doctype html>\n<title>Recipe book</title>\n<script type="module" src="src/app.js"></script>\n',
    "src/app.js": 'import { recipes } from "./recipes.js";\n\nconsole.log("Recipe book");\n',
  });
  commit(recipeBook, marco, 480, "feat(recipes): add the recipe list", {
    "src/recipes.js": recipes(['"Carbonara"', '"Risotto"', '"Lasagna"']),
  });
  commit(recipeBook, giulia, 460, "feat(theme): add the base styles", { "styles.css": styles() });
  git(recipeBook, ["tag", "-a", "v0.1.0", "-m", "First release"], giulia, 455);

  createBranch(recipeBook, "feature/login");
  commit(recipeBook, sara, 440, "feat(login): add the sign-in form", {
    "src/login.js": "export function login(user, password) {\n  return user && password;\n}\n",
  });
  commit(recipeBook, sara, 420, "feat(login): validate the password length", {
    "src/login.js": "export function login(user, password) {\n  return Boolean(user) && password.length >= 8;\n}\n",
  });

  switchTo(recipeBook, "main");
  commit(recipeBook, marco, 430, "refactor(recipes): sort the recipes by name", {
    "src/recipes.js": recipes(['"Carbonara"', '"Lasagna"', '"Risotto"']),
  });
  git(recipeBook, ["merge", "--quiet", "--no-ff", "-m", "Merge branch 'feature/login'", "feature/login"], giulia, 400);
  commit(recipeBook, luca, 380, "docs: list the browser requirements", { "README.md": readme() });
  git(recipeBook, ["tag", "-a", "v0.2.0", "-m", "User sign-in"], luca, 375);
}

function addFeatureBranches() {
  // A feature branch diverging from main.
  createBranch(recipeBook, "feature/search");
  commit(recipeBook, marco, 360, "feat(search): add the search bar", {
    "src/search.js":
      "export function search(recipes, text) {\n  return recipes.filter((recipe) => recipe.includes(text));\n}\n",
  });
  commit(recipeBook, marco, 300, "fix(search): ignore upper and lower case", {
    "src/search.js":
      "export function search(recipes, text) {\n  const query = text.toLowerCase();\n  return recipes.filter((recipe) => recipe.toLowerCase().includes(query));\n}\n",
  });

  switchTo(recipeBook, "main");
  commit(recipeBook, giulia, 340, "feat(recipe-page): show the recipe details", {
    "src/details.js": "export function details(name) {\n  return `<h2>${name}</h2>`;\n}\n",
  });

  // Pushed, then deleted locally: it only exists on origin.
  createBranch(recipeBook, "feature/only-on-origin");
  commit(recipeBook, luca, 330, "feat(theme): try a serif design", {
    "styles.css": styles("  font-family: Georgia, serif;\n  margin: 3rem;\n"),
  });

  switchTo(recipeBook, "main");
  commit(recipeBook, sara, 320, "feat(i18n): add the English texts", {
    "src/i18n.js": 'export const en = { title: "Recipe book" };\n',
  });
}

// Both branches change the README title, the recipe list and several parts of the cart, and one deletes
// the translations the other edits: merging feature/conflicts-with-main into main gives simple, multi-block and
// modify/delete conflicts to try the conflict editor on.
function addConflictingBranches() {
  commit(recipeBook, giulia, 270, "feat(cart): add the shopping cart", { "src/cart.js": cart() });

  createBranch(recipeBook, "feature/conflicts-with-main");
  commit(recipeBook, sara, 260, "docs: rename the title to Home recipe book", {
    "README.md": readme("Home recipe book"),
  });
  commit(recipeBook, sara, 255, "feat(recipes): add tiramisù to the list", {
    "src/recipes.js": recipes(['"Carbonara"', '"Lasagna"', '"Risotto"', '"Tiramisù"']),
  });
  commit(recipeBook, sara, 254, "feat(cart): add coupons and a clear action", { "src/cart.js": cartWithCoupons() });
  git(recipeBook, ["rm", "--quiet", "src/i18n.js"], sara, 253);
  commit(recipeBook, sara, 253, "refactor(i18n): remove the translations");

  switchTo(recipeBook, "main");
  commit(recipeBook, luca, 250, "docs: rename the title to Family recipe book", {
    "README.md": readme("Family recipe book"),
  });
  commit(recipeBook, luca, 248, "feat(cart): round the total and update shipping", {
    "src/cart.js": cartWithRounding(),
  });
  commit(recipeBook, luca, 247, "feat(i18n): add the Vietnamese texts", {
    "src/i18n.js": 'export const en = { title: "Recipe book" };\nexport const vi = { title: "Sổ công thức" };\n',
  });
}

function pushBranches() {
  const branches = ["main", "feature/login", "feature/search", "feature/only-on-origin", "feature/conflicts-with-main"];
  git(recipeBook, ["push", "--quiet", "--follow-tags", "-u", "origin", ...branches]);
  git(recipeBook, ["branch", "--quiet", "-D", "feature/only-on-origin"]);
}

// Tags. A second remote, backup, has the two releases too: deleting v0.1.0 "from every remote"
// removes it from both. v0.2.1 is on origin with its old message and was re-annotated locally:
// pushing it is refused until "replace" is chosen. v0.3.0-rc and local-only were never pushed.
function addTags() {
  createRemote(backup);
  git(recipeBook, ["remote", "add", "backup", backup]);
  git(recipeBook, ["push", "--quiet", "backup", "v0.1.0", "v0.2.0"]);
  git(recipeBook, ["tag", "-a", "v0.2.1", "-m", "Fixes", "main~1"], luca, 300);
  git(recipeBook, ["push", "--quiet", "origin", "v0.2.1"]);
  git(recipeBook, ["tag", "-f", "-a", "v0.2.1", "-m", "Fixes to the README and the cart", "main~1"], luca, 290);
  git(recipeBook, ["tag", "-a", "v0.3.0-rc", "-m", "Release candidate for 0.3.0", "feature/search"], marco, 280);
  git(recipeBook, ["tag", "local-only", "main~3"]);
}

function addForcePushBranches() {
  // Force push examples. feature/force-push-accepted was pushed and then rewritten locally: pushing it is rejected
  // and opens the force push confirmation, which counts the two remote commits it would remove.
  createBranch(recipeBook, "feature/force-push-accepted", "main");
  commit(recipeBook, giulia, 240, "feat(menu): add the weekly menu", {
    "menu.md": "# Weekly menu\n\n- Monday: carbonara\n- Tuesday: risotto\n",
  });
  commit(recipeBook, giulia, 238, "feat(menu): add the desserts", {
    "menu.md": "# Weekly menu\n\n- Monday: carbonara\n- Tuesday: risotto\n\n## Desserts\n\n- Tiramisù\n",
  });
  git(recipeBook, ["push", "--quiet", "-u", "origin", "feature/force-push-accepted"]);
  git(recipeBook, ["reset", "--quiet", "--hard", "HEAD~2"]);
  commit(recipeBook, you, 40, "feat(menu): add the weekly menu with desserts", {
    "menu.md":
      "# Menu\n\n| Day | Dish |\n|---|---|\n| Monday | Carbonara |\n| Tuesday | Risotto |\n| Sunday | Tiramisù |\n",
  });

  // feature/force-push-refused is rewritten too, but a teammate pushes on it after the last fetch (below):
  // the confirmation opens, then the lease refuses to overwrite the teammate's commit.
  createBranch(recipeBook, "feature/force-push-refused", "main");
  commit(recipeBook, luca, 236, "feat(prices): add the recipe prices", {
    "prices.md": "Carbonara 9 €\nRisotto 11 €\n",
  });
  git(recipeBook, ["push", "--quiet", "-u", "origin", "feature/force-push-refused"]);
  git(recipeBook, ["reset", "--quiet", "--hard", "HEAD~1"]);
  commit(recipeBook, you, 35, "feat(prices): add the recipe prices with VAT", {
    "prices.md": "Carbonara 9.90 €\nRisotto 12.10 €\n",
  });
  switchTo(recipeBook, "main");
}

function addUnpushedCommits() {
  // Local commits not pushed yet, on main and feature/search.
  commit(recipeBook, you, 30, "feat(recipes): add the preparation times", { "src/recipes.js": recipes(timedRecipes) });
  switchTo(recipeBook, "feature/search");
  commit(recipeBook, marco, 50, "feat(search): highlight the results", {
    "styles.css": `${styles()}\nmark {\n  background: gold;\n}\n`,
  });

  // One commit ahead of main: merging it into main is a fast-forward.
  createBranch(recipeBook, "fix/fast-forward", "main");
  commit(recipeBook, giulia, 20, "fix(readme): add the missing article", {
    "README.md": readme("Family recipe book", "A collection"),
  });
  switchTo(recipeBook, "main");
}

function addTeammateCommits() {
  // The teammate's clone: two commits already on origin that a fetch will bring in.
  git(root, ["clone", "--quiet", origin, teammate]);
  commit(teammate, marco, 12, "feat(recipes): add the tiramisù recipe", {
    "recipes/tiramisu.md": "# Tiramisù\n\n- mascarpone\n- ladyfingers\n- coffee\n",
  });
  commit(teammate, giulia, 6, "docs: add the recipe index", {
    "recipes/README.md": "The full recipes are in this folder.\n",
  });
  git(teammate, ["push", "--quiet", "origin", "main"]);
  createBranch(teammate, "feature/force-push-refused", "origin/feature/force-push-refused");
  commit(teammate, luca, 4, "feat(prices): add the lasagna price", {
    "prices.md": "Carbonara 9 €\nRisotto 11 €\nLasagna 12 €\n",
  });
  git(teammate, ["push", "--quiet", "origin", "feature/force-push-refused"]);
  switchTo(teammate, "main");
  // The teammate's commit is known locally, so the push is a plain non-fast-forward rejection, but
  // origin/feature/force-push-refused still shows the old tip: fetching from the clone keeps the remote-tracking branch as is.
  git(recipeBook, ["fetch", "--quiet", teammate, "feature/force-push-refused:refs/sandbox/prices"]);
  git(recipeBook, ["update-ref", "-d", "refs/sandbox/prices"]);
}

// A second working tree, opened as its own tab, stopped in the middle of a conflicted merge:
// the main one has local changes, which block merges.
function stopInsideConflictedMerge() {
  git(recipeBook, ["worktree", "add", "--quiet", "-b", "feature/merge-in-progress", conflictWorktree, "main"]);
  try {
    git(conflictWorktree, ["merge", "--no-edit", "feature/conflicts-with-main"]);
  } catch (error) {
    if (!git(conflictWorktree, ["diff", "--name-only", "--diff-filter=U"])) throw error;
    return;
  }
  throw new Error("The sandbox merge did not produce any conflict.");
}

// A stash, then staged, unstaged and untracked changes.
function addLocalChanges() {
  write(recipeBook, {
    "styles.css": styles("  font-family: system-ui;\n  margin: 2rem;\n  background: #111;\n  color: #eee;\n"),
  });
  git(recipeBook, ["stash", "push", "--quiet", "-m", "Try a dark theme"]);
  write(recipeBook, { "src/favorites.js": "export const favorites = new Set();\n" });
  git(recipeBook, ["add", "src/favorites.js"]);
  // A staged rename, shown as "old → new" in the Staged list.
  git(recipeBook, ["mv", "src/details.js", "src/recipe-page.js"]);
  const [carbonara, ...others] = timedRecipes;
  write(recipeBook, {
    "src/app.js":
      'import { recipes } from "./recipes.js";\n\nconsole.log("Recipe book", recipes.length);\n\n// TODO: show the recipes on the page\n',
    "src/recipes.js": `${recipes([carbonara, '{ name: "Gnocchi", minutes: 60 }', ...others])}\nexport const total = recipes.length;\n`,
    "notes.txt": "Ideas: vegetarian recipes, cooking times.\n",
  });
}

// Every fetch or pull from origin first runs this: the teammate pushes a new commit on main and on
// the branch checked out in recipe-book. Its output must stay off stdout, which carries the Git protocol.
function publishTeammateCommitOnEveryFetch() {
  const hook = join(root, "publish-teammate-commit.sh");
  const [name, email] = marco;
  writeFileSync(
    hook,
    `#!/bin/sh
export GIT_CONFIG_GLOBAL='${gitConfig}' GIT_CONFIG_NOSYSTEM=1 GIT_AUTHOR_NAME='${name}' GIT_AUTHOR_EMAIL='${email}' GIT_COMMITTER_NAME='${name}' GIT_COMMITTER_EMAIL='${email}'
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
cd '${teammate}' || exit 1
current=$(git -C '${recipeBook}' symbolic-ref --quiet --short HEAD)
for branch in $(printf '%s\\n' main $current | sort -u); do
  git ls-remote --exit-code --heads origin "$branch" || continue
  git fetch --quiet origin "$branch" && git switch --quiet --force -C "$branch" FETCH_HEAD || continue
  count=$(git rev-list --count HEAD)
  printf 'Update number %s from the teammate.\\n' "$count" > "update-$count.md"
  git add --all && git commit --quiet -m "docs(updates): add teammate update $count on $branch" && git push --quiet origin "$branch"
done >/dev/null 2>&1
exec git upload-pack "$@"
`,
  );
  chmodSync(hook, 0o755);
  git(recipeBook, ["config", "remote.origin.uploadpack", hook]);
}
