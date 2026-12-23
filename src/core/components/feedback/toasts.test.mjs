import test from "node:test";
import assert from "node:assert/strict";
import { createTestServer } from "../../../test/vite-server.mjs";

test("a waiting toast stays until it is settled, then follows the usual times", async (t) => {
  const server = await createTestServer();
  t.after(() => server.close());
  const { dismissToast, settleToast, shownToasts, showToast } = await server.ssrLoadModule(
    "/src/core/components/feedback/Toasts.tsx",
  );
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.window = globalThis;
  const texts = () => shownToasts().map(({ text, action }) => (action ? `${text} [${action.label}]` : text));
  const id = showToast({ text: "Pushed", waiting: true });
  t.mock.timers.tick(9000);
  assert.deepEqual(texts(), ["Pushed"]);
  settleToast(id, { action: { label: "View", run() {} } });
  t.mock.timers.tick(7000);
  assert.deepEqual(texts(), ["Pushed [View]"]);
  t.mock.timers.tick(1500);
  assert.deepEqual(texts(), []);
  const closed = showToast({ text: "Pushed", waiting: true });
  dismissToast(closed);
  settleToast(closed, { text: "Late" });
  assert.deepEqual(texts(), []);
  const plain = showToast({ text: "Pushed", waiting: true });
  settleToast(plain);
  t.mock.timers.tick(3500);
  assert.deepEqual(texts(), []);
});
