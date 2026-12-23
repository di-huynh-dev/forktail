import test from "node:test";
import assert from "node:assert/strict";
import { formatRelativeTime } from "./relative-time.ts";

test("recent dates are relative, older ones show the year only when it differs", () => {
  const now = new Date(2026, 9, 18, 12).getTime();
  assert.equal(formatRelativeTime(now - 20_000, "vi-VN", now), "bây giờ");
  assert.equal(formatRelativeTime(now - 2 * 3600_000, "vi-VN", now), "2 giờ trước");
  assert.equal(formatRelativeTime(now - 86400_000, "en-US", now), "yesterday");
  assert.equal(formatRelativeTime(new Date(2026, 8, 12).getTime(), "vi-VN", now), "12 thg 9");
  assert.equal(formatRelativeTime(new Date(2025, 10, 4).getTime(), "en-US", now), "Nov 4, 2025");
});
