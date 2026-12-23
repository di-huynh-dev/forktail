import { join } from "node:path";
import { readme, recipes } from "./recipe-files.mjs";
import {
  commit,
  createBranch,
  createRemote,
  createRepository,
  git,
  giulia,
  luca,
  marco,
  root,
  sara,
  setYourIdentity,
  switchTo,
  you,
} from "./workspace.mjs";

export const fork = join(root, "fork-with-remotes");
const maintainer = join(root, "remote", "maintainer");
const remotes = Object.fromEntries(
  ["upstream", "origin", "sara", "luca"].map((name) => [name, join(root, "remote", `${name}.git`)]),
);

// A fork with several remotes: origin is your fork, upstream the original project, sara and luca two
// colleagues' forks. Every remote has branches the others lack, main is behind upstream/main (the fork
// needs syncing) and luca was never fetched, so it has no remote branches yet.
export function buildFork() {
  for (const path of Object.values(remotes)) createRemote(path);
  addSharedHistory();
  addForkBranches();
  moveUpstreamAhead();
  cloneYourFork();
}

// The maintainer's clone writes upstream's history and, by URL, the forks' own branches.
function addSharedHistory() {
  createRepository(maintainer);
  commit(maintainer, giulia, 600, "chore: set up the project", {
    "README.md": readme(),
    "src/recipes.js": recipes(['"Carbonara"', '"Risotto"']),
  });
  commit(maintainer, marco, 580, "feat(recipes): add lasagna to the list", {
    "src/recipes.js": recipes(['"Carbonara"', '"Lasagna"', '"Risotto"']),
  });
  git(maintainer, ["tag", "-a", "v1.0.0", "-m", "First release"], giulia, 575);
  // The forks start here.
  for (const path of Object.values(remotes)) git(maintainer, ["push", "--quiet", "--follow-tags", path, "main"]);
}

function addForkBranches() {
  createBranch(maintainer, "feature/allergens");
  commit(maintainer, sara, 520, "feat(allergens): add the allergen list", {
    "allergens.md": "# Allergens\n\n- Carbonara: eggs, gluten\n- Lasagna: gluten, milk\n",
  });
  commit(maintainer, sara, 500, "feat(allergens): add the risotto allergens", {
    "allergens.md": "# Allergens\n\n- Carbonara: eggs, gluten\n- Lasagna: gluten, milk\n- Risotto: milk\n",
  });
  git(maintainer, ["push", "--quiet", remotes.sara, "feature/allergens"]);

  // sara's own main: checking out sara/main next to your main (which tracks origin) creates sara-main.
  createBranch(maintainer, "sara-main", "main");
  commit(maintainer, sara, 490, "docs: add the translation notes", {
    "notes.md": "Translate the recipes into Vietnamese.\n",
  });
  git(maintainer, ["push", "--quiet", remotes.sara, "sara-main:main"]);

  createBranch(maintainer, "feature/photos", "main");
  commit(maintainer, you, 450, "feat(photos): add the photo folder", {
    "photos/README.md": "Recipe photos, one per dish.\n",
  });
  git(maintainer, ["push", "--quiet", remotes.origin, "feature/photos"]);

  switchTo(maintainer, "main");
  git(maintainer, ["branch", "--quiet", "-D", "feature/allergens", "sara-main", "feature/photos"]);
}

// Upstream moves on after the forks: a maintenance branch and three new commits on main.
function moveUpstreamAhead() {
  createBranch(maintainer, "release/pro-1.0.1");
  commit(maintainer, giulia, 400, "fix(readme): correct the introduction", {
    "README.md": readme("Recipe book", "Curated collection"),
  });
  git(maintainer, ["tag", "-a", "v1.0.1", "-m", "Fixes"], giulia, 399);

  switchTo(maintainer, "main");
  commit(maintainer, marco, 300, "feat(recipes): add tiramisù to the list", {
    "src/recipes.js": recipes(['"Carbonara"', '"Lasagna"', '"Risotto"', '"Tiramisù"']),
  });
  commit(maintainer, giulia, 200, "feat(desserts): add the dessert page", {
    "desserts.md": "# Desserts\n\n- Tiramisù\n",
  });
  commit(maintainer, luca, 100, "docs: index the recipes in the README", {
    "README.md": readme("Recipe book", "Indexed collection"),
  });
  git(maintainer, ["push", "--quiet", "--follow-tags", remotes.upstream, "main", "release/pro-1.0.1"]);
}

// Your clone of the fork.
function cloneYourFork() {
  git(root, ["clone", "--quiet", remotes.origin, fork]);
  setYourIdentity(fork);
  for (const name of ["upstream", "sara", "luca"]) git(fork, ["remote", "add", name, remotes[name]]);
  git(fork, ["fetch", "--quiet", "--tags", "upstream"]);
  git(fork, ["fetch", "--quiet", "sara"]);

  // Your branch: pushed to origin, then one more local commit to push.
  createBranch(fork, "feature/vegan-menu");
  commit(fork, you, 60, "feat(vegan-menu): add the vegan menu", {
    "vegan.md": "# Vegan menu\n\n- Mushroom risotto\n",
  });
  git(fork, ["push", "--quiet", "-u", "origin", "feature/vegan-menu"]);
  commit(fork, you, 10, "feat(vegan-menu): add a dessert", {
    "vegan.md": "# Vegan menu\n\n- Mushroom risotto\n- Lemon sorbet\n",
  });

  // Reviewing a colleague's branch: tracks sara/feature/allergens.
  createBranch(fork, "feature/review-allergens", "--track", "sara/feature/allergens");
  switchTo(fork, "main");
}
