import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyHints,
  profileOf,
  updateProfile,
  resolveMapping,
  productionOf,
  readProjectProfiles,
  saveProductionBranch,
  stageOf,
  writeProjectProfiles,
} from "./project-profiles.ts";

test("a chosen production branch is remembered per repository", () => {
  const first = saveProductionBranch({}, "/work/shop", "master");
  const both = saveProductionBranch(first, "/work/panel", "main");
  assert.equal(productionOf(both, "/work/shop"), "master");
  assert.equal(productionOf(both, "/work/panel"), "main");
  assert.equal(productionOf(both, "/work/other"), null);
  assert.deepEqual(first, { "/work/shop": { production: "master" } });
  assert.deepEqual(readProjectProfiles(writeProjectProfiles(both)), both);
});

test("damaged or foreign saved profiles start empty instead of failing", () => {
  assert.deepEqual(readProjectProfiles(null), {});
  assert.deepEqual(readProjectProfiles("{broken"), {});
  assert.deepEqual(readProjectProfiles("[]"), {});
  assert.deepEqual(
    readProjectProfiles(
      JSON.stringify({
        version: 1,
        profiles: { "/a": { production: 3 }, "/b": null, "/c": { production: " " }, "/d": { production: "main" } },
      }),
    ),
    { "/d": { production: "main" } },
  );
});

test("a repository folder named like an object property has no profile of its own", () => {
  assert.equal(productionOf({}, "constructor"), null);
  assert.equal(productionOf({}, "__proto__"), null);
});

test("v1 production choices survive v2 edits and a single-path reset", () => {
  const legacy = readProjectProfiles(JSON.stringify({ version: 1, profiles: { "/one": { production: "master" } } }));
  const profile = { remote: "team", development: "feature/new", staging: "qa", production: "release" };
  const current = updateProfile(legacy, "/two", profile);
  const saved = readProjectProfiles(writeProjectProfiles(current));
  assert.deepEqual(profileOf(saved, "/two"), profile);
  assert.deepEqual(saveProductionBranch(saved, "/two", "live")["/two"], { ...profile, production: "live" });
  assert.deepEqual(updateProfile(saved, "/two", null), legacy);
});
test("profile validation covers automatic selections and unavailable branches", () => {
  const branches = ["dev", "develop", "qa", "main", "master"];
  assert.deepEqual(resolveMapping(branches, {}).automatic, {
    development: "dev",
    staging: undefined,
    production: undefined,
  });
  assert.equal(resolveMapping(branches, { staging: "dev" }).duplicate, true);
  assert.equal(resolveMapping(branches, { production: "gone" }).missing, true);
  assert.equal(resolveMapping(branches, { production: "master", staging: "qa" }).duplicate, false);
});

test("detection fills missing values and keeps overrides across reload", () => {
  const draft = applyHints(
    { stagingKey: "KEEP", productionDeploy: "manual" },
    {
      development: null,
      staging: { versionKey: "BUILD_VERSION", deployment: "tag" },
      live: { versionKey: "VERSION", deployment: "branch" },
      production: "master",
      stagingMode: "pick",
    },
  );
  assert.deepEqual(readProjectProfiles(writeProjectProfiles({ "/repo": draft }))["/repo"], {
    production: "master",
    stagingMode: "pick",
    stagingKey: "KEEP",
    stagingDeploy: "tag",
    productionKey: "VERSION",
    productionDeploy: "manual",
  });
});

test("a branch belongs to the environment of the profile, or of its usual name", () => {
  assert.deepEqual(
    ["dev", "develop", "staging", "main", "master", "feature/x"].map((branch) => stageOf(null, branch)),
    ["development", "development", "staging", "production", "production", null],
  );
  const profile = { production: "live", staging: "uat" };
  assert.deepEqual(
    ["live", "main", "uat", "staging", "dev"].map((branch) => stageOf(profile, branch)),
    ["production", null, "staging", null, "development"],
  );
});
