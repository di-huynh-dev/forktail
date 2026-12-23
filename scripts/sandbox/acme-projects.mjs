import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  commit,
  createRemote,
  createRepository,
  git,
  giulia,
  marco,
  root,
  setYourIdentity,
  write,
  you,
} from "./workspace.mjs";

const folder = join(root, "acme");
const remotes = join(root, "remote", "acme");
const teammates = join(root, "remote", "acme-teammate");
const pathOf = (name) => join(folder, name);

const states = {
  storefront: () => {},
  "orders-api": (name) => {
    publish(name, "feat(orders): add the order list", { "src/orders.js": "export const orders = [];\n" });
    publish(name, "fix(orders): sort the orders by date", { "src/sort.js": "export const newestFirst = true;\n" });
  },
  "payments-api": (name) => {
    write(pathOf(name), { "src/index.js": 'export const service = "payments-api";\nexport const currency = "EUR";\n' });
  },
  inventory: (name) => {
    publish(name, "feat(stock): count the items in stock", { "src/stock.js": "export const stock = 0;\n" });
    commit(pathOf(name), you, 2, "docs: explain how to count the stock", {
      "docs/stock.md": "# Stock\n\nCount every Friday.\n",
    });
  },
  notifications: (name) => {
    publish(name, "feat(email): send the receipts by email", { "src/index.js": 'export const service = "email";\n' });
    commit(pathOf(name), you, 2, "feat(sms): send the receipts by text message", {
      "src/index.js": 'export const service = "sms";\n',
    });
    try {
      git(pathOf(name), ["merge", "--no-edit", "origin/main"]);
    } catch {
      return;
    }
    throw new Error("The notifications merge did not produce any conflict.");
  },
  reports: (name) => rmSync(pathOf(name), { recursive: true, force: true }),
};

export const acmeProjects = { name: "acme", paths: Object.keys(states).map(pathOf) };

export function buildAcmeProjects() {
  for (const path of [folder, remotes, teammates]) mkdirSync(path, { recursive: true });
  for (const [name, reachState] of Object.entries(states)) {
    createProject(name);
    reachState(name);
  }
}

function createProject(name) {
  const remote = join(remotes, `${name}.git`);
  const teammate = join(teammates, name);
  createRemote(remote);
  createRepository(teammate);
  commit(teammate, giulia, 200, "chore: set up the project", {
    "README.md": `# ${name}\n`,
    "src/index.js": `export const service = "${name}";\n`,
  });
  git(teammate, ["remote", "add", "origin", remote]);
  git(teammate, ["push", "--quiet", "-u", "origin", "main"]);
  git(root, ["clone", "--quiet", remote, pathOf(name)]);
  setYourIdentity(pathOf(name));
}

function publish(name, message, files) {
  const teammate = join(teammates, name);
  commit(teammate, marco, 5, message, files);
  git(teammate, ["push", "--quiet"]);
  git(pathOf(name), ["fetch", "--quiet"]);
}
