import { describe, expect, it } from "vitest";
import { BUILD_RELOAD_MIN_INTERVAL_MS, shouldReloadForBuild } from "@/lib/build-version";

describe("shouldReloadForBuild", () => {
  const now = 10 * BUILD_RELOAD_MIN_INTERVAL_MS;

  it("reloads when the server runs a different build", () => {
    expect(shouldReloadForBuild("b1", "b2", 0, now)).toBe(true);
  });

  it("stays put when builds match", () => {
    expect(shouldReloadForBuild("b1", "b1", 0, now)).toBe(false);
  });

  it("never reloads without both ids (dev builds, read failure)", () => {
    expect(shouldReloadForBuild(undefined, "b2", 0, now)).toBe(false);
    expect(shouldReloadForBuild("b1", "", 0, now)).toBe(false);
    expect(shouldReloadForBuild(null, null, 0, now)).toBe(false);
  });

  it("rate-limits reloads so a mismatch cannot loop", () => {
    expect(shouldReloadForBuild("b1", "b2", now - 1_000, now)).toBe(false);
    expect(shouldReloadForBuild("b1", "b2", now - BUILD_RELOAD_MIN_INTERVAL_MS, now)).toBe(true);
  });
});
