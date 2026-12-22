import { join } from "node:path";
import {
  commit,
  createRepository,
  git,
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

export const manyBranches = join(root, "many-branches-and-files");

const regions = [
  ["piedmont", giulia],
  ["liguria", marco],
  ["tuscany", sara],
  ["campania", luca],
  ["sicily", giulia],
  ["sardinia", marco],
];
const branchOf = (region) => `feature/${region}-traditional-recipes`;

// Layout edge cases: six unmerged branches make a wide graph, and 200 untracked files against 3 staged
// ones (a rename among them) split the Unstaged and Staged lists by file count.
export function buildManyBranches() {
  createRepository(manyBranches);
  setYourIdentity(manyBranches);
  commit(manyBranches, giulia, 300, "chore: set up the regional archive", {
    "README.md": "# Regional recipe archive\n",
    "notes/sources.md": "Sources of the recipes.\n",
  });
  addParallelBranches();
  commit(manyBranches, sara, 20, "docs: add dates to the sources", {
    "notes/sources.md": "Sources of the recipes, with dates.\n",
  });
  git(manyBranches, ["tag", "-a", "v1.0.0-complete-archive", "-m", "Complete archive"], sara, 19);
  addStagedFiles();
  addUntrackedFiles();
}

function addParallelBranches() {
  for (const [index, [region]] of regions.entries())
    git(manyBranches, ["branch", branchOf(region), "main"], you, 290 - index);
  for (let round = 0; round < 3; round++) {
    const recipe = round + 1;
    for (const [index, [region, author]] of regions.entries()) {
      switchTo(manyBranches, branchOf(region));
      commit(
        manyBranches,
        author,
        280 - round * 40 - index * 5,
        `feat(${region}): add recipe ${recipe} with ingredients, timings and family variations`,
        { [`${region}/recipe-${recipe}.md`]: `# Recipe ${recipe}\n` },
      );
    }
  }
  switchTo(manyBranches, "main");
}

function addStagedFiles() {
  write(manyBranches, { "notes/list.md": "List of the recipes.\n" });
  git(manyBranches, ["add", "notes/list.md"]);
  git(manyBranches, ["mv", "notes/sources.md", "notes/bibliography.md"]);
  write(manyBranches, { "README.md": "# Regional recipe archive\n\nOne recipe per file.\n" });
  git(manyBranches, ["add", "README.md"]);
}

function addUntrackedFiles() {
  const files = {};
  for (let index = 1; index <= 200; index++)
    files[`imported/recipe-${String(index).padStart(3, "0")}.md`] = `# Imported recipe ${index}\n`;
  write(manyBranches, files);
}
