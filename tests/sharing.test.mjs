import assert from "node:assert/strict";
import test from "node:test";
import { shareVisibility } from "../lib/sharing.ts";

test("sharing needs an explicit audience", () => {
  for (const value of [undefined, null, false, "", "friends", "PUBLIC"]) {
    assert.equal(shareVisibility(value), null);
  }
  assert.equal(shareVisibility("unlisted"), "unlisted");
  assert.equal(shareVisibility("public"), "public");
});
