import test from "node:test";
import assert from "node:assert/strict";
import { envKind, isCiPath, isKeyName, isLockfile, isMigrationPath } from "./path-kinds.ts";

test("environment files are told apart from their examples", () => {
  assert.deepEqual([".env", "api/.env.production", "deploy/prod.env", ".envrc"].map(envKind), Array(4).fill("secret"));
  assert.deepEqual(
    [".env.example", "api/.env.sample", ".env.template", ".env.local.dist"].map(envKind),
    Array(4).fill("example"),
  );
  assert.deepEqual(["environment.ts", "src/env.ts", "docs/env/readme.md"].map(envKind), [null, null, null]);
});

test("key stores and SSH keys are known by name, public keys are not keys", () => {
  assert.deepEqual(["id_rsa", "ssh/id_ed25519", "app.p12", "Release.KEYSTORE"].map(isKeyName), Array(4).fill(true));
  assert.deepEqual(["id_rsa.pub", "cert.pem", "keystore.ts"].map(isKeyName), [false, false, false]);
});

test("pipelines, migrations and lockfiles are found at any depth", () => {
  assert.deepEqual([".gitlab-ci.yml", ".github/workflows/ci.yml", "app/Jenkinsfile"].map(isCiPath), [true, true, true]);
  assert.equal(isCiPath("src/ci.ts"), false);
  assert.deepEqual(["db/migrations/1.sql", "src/migrate/a.ts", "immigration/a.ts"].map(isMigrationPath), [
    true,
    true,
    false,
  ]);
  assert.deepEqual(["Cargo.lock", "web/package-lock.json", "src/lock.ts"].map(isLockfile), [true, true, false]);
});
