import assert from "node:assert/strict";
import test from "node:test";
import { validated } from "../app/src/settings.js";

test("saved editor settings are used only as far as they are known", () => {
  const defaults = { keys: "standard", textSize: 13, wrap: false };
  assert.deepEqual(validated(null), defaults);
  assert.deepEqual(validated({ keys: "toString", textSize: 400, wrap: "yes" }), defaults);
  assert.deepEqual(validated({ keys: "vim", textSize: 18, wrap: true, other: 1 }), { keys: "vim", textSize: 18, wrap: true });
});
