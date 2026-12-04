import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FINAL_TEST_SIZE,
  isMastered,
  MASTERY_ACCURACY,
  MASTERY_AVG_MS,
  TABLE_TEST_SIZE,
} from "../src/lib/times-content.ts";

test("mastery requires 100% correct and an average under 3 seconds", () => {
  assert.equal(MASTERY_ACCURACY, 1);
  assert.equal(MASTERY_AVG_MS, 3000);
  assert.equal(TABLE_TEST_SIZE, 12);
  assert.equal(FINAL_TEST_SIZE, 36);

  assert.equal(isMastered(12, 12, 2999), true);
  assert.equal(isMastered(12, 12, 3000), false);
  assert.equal(isMastered(11, 12, 2000), false);
  assert.equal(isMastered(10, 12, 900), false);
  assert.equal(isMastered(0, 12, 900), false);
  assert.equal(isMastered(0, 0, 1000), false);

  assert.equal(isMastered(36, 36, 1500), true);
  assert.equal(isMastered(35, 36, 1500), false);
  assert.equal(isMastered(36, 36, 4000), false);
});
