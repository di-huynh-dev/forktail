import { test } from "node:test";
import assert from "node:assert/strict";
import { hostError, uncertainWrite } from "./hosting.ts";

test("a write counts as uncertain only when the server may still have received it", () => {
  const uncertain = ["network", "server", "invalid_response", "internal"];
  for (const code of [...uncertain, "glab_failed", "glab_timeout", "gh_failed", "gh_timeout"])
    assert.equal(uncertainWrite({ code }), true, code);
  for (const code of ["glab_missing", "gh_missing", "forbidden", "not_allowed", "changed"])
    assert.equal(uncertainWrite({ code }), false, code);
  assert.deepEqual(hostError(new Error("no code")), { code: "internal" });
});
