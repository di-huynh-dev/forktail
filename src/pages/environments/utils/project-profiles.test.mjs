import { test } from "node:test";
import assert from "node:assert/strict";
import { productionOf, readProjectProfiles, saveProductionBranch, writeProjectProfiles } from "./project-profiles.ts";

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
