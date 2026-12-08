import { describe, expect, it } from "vitest";
import {
  buildLevelStations,
  homeStationWindow,
  levelFromXp,
  levelProgress,
} from "../levels-map";
import {
  displayModeStorageKey,
  parseDisplayModeOverride,
  resolveDisplayMode,
} from "../kids-mode";

describe("levelFromXp / levelProgress", () => {
  it("matches the gamification level formula (100 XP per level)", () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(99)).toBe(1);
    expect(levelFromXp(100)).toBe(2);
    expect(levelFromXp(250)).toBe(3);
    expect(levelFromXp(-50)).toBe(1);
  });

  it("reports real progress inside the current level", () => {
    expect(levelProgress(0)).toEqual({ intoLevel: 0, toNextLevel: 100 });
    expect(levelProgress(250)).toEqual({ intoLevel: 50, toNextLevel: 50 });
    expect(levelProgress(199)).toEqual({ intoLevel: 99, toNextLevel: 1 });
  });
});

describe("buildLevelStations", () => {
  it("unlocks stations in order from real XP: done, then current, then locked", () => {
    const stations = buildLevelStations({ xpTotal: 250 });
    expect(stations[0]).toMatchObject({ level: 1, state: "done", requiredXp: 0, xpToUnlock: 0 });
    expect(stations[1]).toMatchObject({ level: 2, state: "done", requiredXp: 100 });
    expect(stations[2]).toMatchObject({ level: 3, state: "current", requiredXp: 200, xpToUnlock: 0 });
    expect(stations[3]).toMatchObject({ level: 4, state: "locked", requiredXp: 300, xpToUnlock: 50 });
    expect(stations[4]).toMatchObject({ level: 5, state: "locked", xpToUnlock: 150 });
    // Exactly one current station, and locked ones only after it.
    expect(stations.filter((s) => s.state === "current")).toHaveLength(1);
    const states = stations.map((s) => s.state);
    expect(states.indexOf("locked")).toBeGreaterThan(states.indexOf("current"));
  });

  it("a brand-new child stands on station 1 with everything else locked", () => {
    const stations = buildLevelStations({ xpTotal: 0 });
    expect(stations[0].state).toBe("current");
    expect(stations.slice(1).every((s) => s.state === "locked")).toBe(true);
    expect(stations[1].xpToUnlock).toBe(100);
  });

  it("every station links to a real activity page", () => {
    const hrefs = new Set(buildLevelStations({ xpTotal: 0 }).map((s) => s.href));
    for (const href of hrefs) expect(href.startsWith("/")).toBe(true);
    expect(hrefs.has("/daily-review")).toBe(true);
    expect(hrefs.has("/times-tables")).toBe(true);
  });

  it("hides the times-tables station when the grade does not do it", () => {
    const stations = buildLevelStations({ xpTotal: 0, showTimesTables: false });
    expect(stations.some((s) => s.href === "/times-tables")).toBe(false);
  });

  it("KG children get KG activities instead of the standard path", () => {
    const stations = buildLevelStations({ xpTotal: 120, isKg: true });
    expect(stations[0].href).toBe("/kg");
    expect(stations.some((s) => s.href === "/kg/write")).toBe(true);
    expect(stations.some((s) => s.href === "/exam")).toBe(false);
    expect(stations[1].state).toBe("current");
  });

  it("grows past the minimum so the current station is always on the map", () => {
    const stations = buildLevelStations({ xpTotal: 5000 });
    expect(stations.length).toBe(54); // level 51 + 3 ahead
    expect(stations.find((s) => s.state === "current")?.level).toBe(51);
    expect(stations[stations.length - 1].state).toBe("locked");
  });
});

describe("homeStationWindow", () => {
  it("shows a little behind and more ahead of the current station", () => {
    const window = homeStationWindow(buildLevelStations({ xpTotal: 450 }));
    expect(window.map((s) => s.level)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(window.find((s) => s.state === "current")?.level).toBe(5);
  });

  it("starts at station 1 for a new child", () => {
    const window = homeStationWindow(buildLevelStations({ xpTotal: 0 }));
    expect(window[0].level).toBe(1);
    expect(window[0].state).toBe("current");
  });
});

describe("resolveDisplayMode (وضع الصغيرين)", () => {
  it("auto-picks kids mode for KG and primary (e.g. 4th primary)", () => {
    expect(resolveDisplayMode("KG1")).toBe("kids");
    expect(resolveDisplayMode("KG2")).toBe("kids");
    expect(resolveDisplayMode("الصف الرابع الابتدائي")).toBe("kids");
    expect(resolveDisplayMode("الصف الأول الابتدائي")).toBe("kids");
  });

  it("auto-picks standard (smaller) for preparatory and up (e.g. 2nd preparatory)", () => {
    expect(resolveDisplayMode("الصف الثاني الإعدادي")).toBe("standard");
    expect(resolveDisplayMode("الصف الأول الثانوي")).toBe("standard");
    expect(resolveDisplayMode("سنة أولى جامعة")).toBe("standard");
    expect(resolveDisplayMode("")).toBe("standard");
    expect(resolveDisplayMode(null)).toBe("standard");
  });

  it("a saved manual toggle always wins over the grade", () => {
    expect(resolveDisplayMode("الصف الثاني الإعدادي", "kids")).toBe("kids");
    expect(resolveDisplayMode("الصف الرابع الابتدائي", "standard")).toBe("standard");
  });

  it("parses only valid saved overrides and keys storage per child", () => {
    expect(parseDisplayModeOverride("kids")).toBe("kids");
    expect(parseDisplayModeOverride("standard")).toBe("standard");
    expect(parseDisplayModeOverride("big")).toBeNull();
    expect(parseDisplayModeOverride(null)).toBeNull();
    expect(displayModeStorageKey("child-1")).toBe("rafeeq-display-mode:child-1");
    expect(displayModeStorageKey(null)).toBe("rafeeq-display-mode:default");
  });
});
