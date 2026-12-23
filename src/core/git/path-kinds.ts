const lockfiles = [
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "composer.lock",
  "Gemfile.lock",
  "poetry.lock",
  "uv.lock",
  "Pipfile.lock",
  "go.sum",
  "pubspec.lock",
  "Podfile.lock",
  "packages.lock.json",
];

export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const isLockfile = (path: string) => lockfiles.includes(baseName(path));
export const isMigrationPath = (path: string) => /(^|\/)(migrations?|migrate)\//i.test(path);
export const isCiPath = (path: string) =>
  /(^|\/)(\.gitlab-ci[^/]*\.ya?ml|Jenkinsfile)$|^\.(gitlab|github|circleci)\//.test(path);
export const isKeyName = (path: string) =>
  /^id_(rsa|dsa|ecdsa|ed25519)$|\.(p12|pfx|ppk|jks|keystore)$/i.test(baseName(path));

export function envKind(path: string): "secret" | "example" | null {
  const name = baseName(path);
  if (!/^\.env(\.|rc$|$)|\.env$/i.test(name)) return null;
  return /\.(example|sample|template|dist|defaults?)$/i.test(name) ? "example" : "secret";
}
