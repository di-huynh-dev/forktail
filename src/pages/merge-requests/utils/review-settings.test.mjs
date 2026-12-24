import { test } from "node:test";
import assert from "node:assert/strict";
import { projectKey, readProject, readProjects, saveProject } from "./review-settings.ts";

const key = projectKey({ instance: "https://git.example/" }, "acme/shop");
const defaults = { checksOff: [], ai: false, rulesOff: [], rules: "" };
const with_ = (values) => ({ ...defaults, ...values });

test("a choice belongs to the project on its server, not to the folder of a clone", () => {
  assert.equal(key, "https://git.example/|acme/shop");
  const all = saveProject({}, key, with_({ checksOff: ["any"], ai: true }));
  assert.deepEqual(readProject(all, key), with_({ checksOff: ["any"], ai: true }));
  const other = projectKey({ instance: "https://git.example/" }, "acme/api");
  assert.deepEqual(readProject(all, other), defaults);
  const both = saveProject(all, other, with_({ rules: "No any.", rulesOff: ["1"] }));
  assert.deepEqual(readProject(both, key), with_({ checksOff: ["any"], ai: true }));
  assert.deepEqual(readProject(both, other), with_({ rules: "No any.", rulesOff: ["1"] }));
});

test("defaults are not stored", () => {
  const all = saveProject({}, key, with_({ checksOff: ["any"] }));
  assert.deepEqual(saveProject(all, key, defaults), {});
  for (const values of [{ ai: true }, { rulesOff: ["1"] }, { rules: "a" }])
    assert.notDeepEqual(saveProject({}, key, with_(values)), {});
});

test("damaged or unknown saved values fall back to every check on and AI off", () => {
  for (const raw of [null, "", "{", "[]", "null", "7", `{"${key}":null}`, `{"${key}":{"checksOff":"any"}}`])
    assert.deepEqual(readProject(readProjects(raw), key), defaults, String(raw));
  const mixed = {
    [key]: { checksOff: ["any", "later", 3, "any"], ai: "yes", rulesOff: ["1", 2, "1"], rules: 4 },
  };
  assert.deepEqual(readProject(mixed, key), with_({ checksOff: ["any"], rulesOff: ["1"] }));
  assert.deepEqual(readProject({ [key]: { checksOff: ["any"] } }, key), with_({ checksOff: ["any"] }));
});
