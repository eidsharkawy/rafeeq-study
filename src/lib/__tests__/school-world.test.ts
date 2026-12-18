import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-school-world-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { ThemedRafiqArt } from "../../components/learn/ThemedRafiqArt";
import { closeDb, getDb } from "../db";
import { getDisplayPrefs, setDisplayPrefs } from "../eight-ideas";
import {
  ALL_SUBJECTS_ROUTE,
  COURTYARD_BOUNDS,
  DEFAULT_CHARACTER_POS,
  DEFAULT_GAME_MODE,
  MAX_WORLD_DOORS,
  NORMAL_HOME_ROUTE,
  SCHOOL_WORLD_ROUTE,
  applyGameModeSelection,
  clampToCourtyard,
  computeDoorLayout,
  computeWalkPlan,
  gameModeCacheKey,
  getClassroomActions,
  getClassroomLessonLinks,
  isFromSchoolWorld,
  parseGameMode,
  parseGameModeCache,
  parseGameModeDb,
  schoolWorldFolderHref,
  schoolWorldSubjectQuizHref,
  selectWorldSubjects,
  stepPositionByKey,
} from "../school-world";
import type { FolderWithStats } from "../types";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const ROOT = path.join(__dirname, "..", "..", "..");
const readProjectFile = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
// globals.css was split into ordered parts (Wonder audit round 3);
// the global stylesheet under test is their concatenation in import order.
const GLOBAL_CSS_PARTS = [
  "src/app/styles/foundation.css",
  "src/app/styles/dark-mode.css",
  "src/app/styles/design-system.css",
  "src/app/styles/student-themes.css",
  "src/app/styles/school-world.css",
  "src/app/styles/feature-pages.css",
];
const readGlobalCss = () => GLOBAL_CSS_PARTS.map((p) => readProjectFile(p)).join("\n");


function makeFolder(overrides: Partial<FolderWithStats> & { id: string; name: string }): FolderWithStats {
  return {
    parent_id: null,
    kind: "subject",
    subject_type: "science",
    grade_level: "الصف الرابع",
    color: "#146B5E",
    icon: "flask",
    description: "",
    sort_order: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    words_count: 0,
    mastered_words_count: 0,
    weak_words_count: 0,
    cards_count: 0,
    questions_count: 0,
    children_count: 0,
    ...overrides,
  };
}

describe("gameMode parsing, cache keys, and optimistic rollback", () => {
  it("parses valid booleans and normalizes missing/invalid values to false", () => {
    expect(DEFAULT_GAME_MODE).toBe(false);
    expect(parseGameMode(true)).toBe(true);
    expect(parseGameMode(false)).toBe(false);
    expect(parseGameMode("true")).toBe(false);
    expect(parseGameMode(1)).toBe(false);
    expect(parseGameMode(0)).toBe(false);
    expect(parseGameMode(null)).toBe(false);
    expect(parseGameMode(undefined)).toBe(false);
    expect(parseGameMode({})).toBe(false);

    expect(parseGameModeDb(1)).toBe(true);
    expect(parseGameModeDb(true)).toBe(true);
    expect(parseGameModeDb(0)).toBe(false);
    expect(parseGameModeDb(null)).toBe(false);
    expect(parseGameModeDb("1")).toBe(false);

    expect(parseGameModeCache("true")).toBe(true);
    expect(parseGameModeCache("false")).toBe(false);
    expect(parseGameModeCache("1")).toBe(false);
    expect(parseGameModeCache(null)).toBe(false);

    // Per-student cache keys never collide across children
    expect(gameModeCacheKey("child-1")).toBe("rafiq-game-mode:child-1");
    expect(gameModeCacheKey("child-1")).not.toBe(gameModeCacheKey("child-2"));
  });

  it("applies optimistically on save success and rolls back cleanly on failure", async () => {
    const okLog: boolean[] = [];
    const okRes = await applyGameModeSelection({
      previous: false,
      next: true,
      apply: (v) => okLog.push(v),
      save: async (v) => ({ ok: true, confirmed: v }),
    });
    expect(okRes).toEqual({ ok: true, gameMode: true });
    expect(okLog).toEqual([true, true]);

    const failLog: boolean[] = [];
    const failRes = await applyGameModeSelection({
      previous: false,
      next: true,
      apply: (v) => failLog.push(v),
      save: async () => ({ ok: false }),
    });
    expect(failRes.ok).toBe(false);
    expect(failRes.gameMode).toBe(false);
    expect(failRes.error).toBeTruthy();
    expect(failLog).toEqual([true, false]);
  });
});

describe("display-prefs gameMode DB persistence & legacy migration", () => {
  it("migrates an older DB missing child_display_prefs.game_mode and preserves existing rows", () => {
    // Prepare a separate legacy DB file without game_mode column
    closeDb();
    const legacyDbPath = path.join(tmpDir, "legacy.db");
    process.env.DATABASE_PATH = legacyDbPath;
    const legacyDb = getDb();
    legacyDb.exec(`
      CREATE TABLE IF NOT EXISTS child_display_prefs (
        child_id TEXT PRIMARY KEY,
        theme TEXT NOT NULL DEFAULT 'light',
        font_scale TEXT NOT NULL DEFAULT 'normal',
        companion TEXT NOT NULL DEFAULT 'full',
        character TEXT NOT NULL DEFAULT 'boy',
        student_theme TEXT NOT NULL DEFAULT 'retro',
        updated_at TEXT NOT NULL
      );
      INSERT INTO child_display_prefs (child_id, theme, font_scale, companion, character, student_theme, updated_at)
      VALUES ('legacy-child', 'dark', 'large', 'mini', 'girl', 'anime', '2026-01-01T00:00:00.000Z');
    `);

    const beforeCols = legacyDb
      .prepare("PRAGMA table_info(child_display_prefs)")
      .all() as Array<{ name: string }>;
    expect(beforeCols.some((c) => c.name === "game_mode")).toBe(false);

    // Calling getDisplayPrefs triggers additive PRAGMA-guarded ALTER TABLE
    const prefs = getDisplayPrefs("legacy-child");
    expect(prefs).toMatchObject({
      theme: "dark",
      fontScale: "large",
      companion: "mini",
      character: "girl",
      studentTheme: "anime",
      gameMode: false,
    });

    const afterCols = legacyDb
      .prepare("PRAGMA table_info(child_display_prefs)")
      .all() as Array<{ name: string }>;
    expect(afterCols.some((c) => c.name === "game_mode")).toBe(true);

    // Round-trip write on migrated DB
    const updated = setDisplayPrefs("legacy-child", { gameMode: true });
    expect(updated.gameMode).toBe(true);
    expect(getDisplayPrefs("legacy-child").gameMode).toBe(true);
    // Preserves other prefs
    expect(getDisplayPrefs("legacy-child").studentTheme).toBe("anime");
  });

  it("persists gameMode independently per student and sanitizes invalid values to false", () => {
    closeDb();
    process.env.DATABASE_PATH = path.join(tmpDir, "fresh.db");
    getDb();

    expect(getDisplayPrefs("kid-a").gameMode).toBe(false);
    expect(getDisplayPrefs("kid-b").gameMode).toBe(false);

    setDisplayPrefs("kid-a", { gameMode: true, studentTheme: "cartoon" });
    expect(getDisplayPrefs("kid-a").gameMode).toBe(true);
    expect(getDisplayPrefs("kid-b").gameMode).toBe(false);

    // Updating another pref must not reset gameMode
    setDisplayPrefs("kid-a", { theme: "dark" });
    expect(getDisplayPrefs("kid-a")).toMatchObject({
      gameMode: true,
      studentTheme: "cartoon",
      theme: "dark",
    });

    // Invalid gameMode values normalize to false
    const invalid = setDisplayPrefs("kid-a", {
      gameMode: "yes" as unknown as boolean,
    });
    expect(invalid.gameMode).toBe(false);
    expect(getDisplayPrefs("kid-a").gameMode).toBe(false);
  });
});

describe("subject selection from folders payload", () => {
  it("returns every visible subject (no door cap) and excludes hidden subjects", () => {
    const grade = makeFolder({ id: "g4", name: "الصف الرابع", kind: "grade", parent_id: null });
    const subjects = Array.from({ length: 10 }, (_, i) =>
      makeFolder({
        id: `sub-${i + 1}`,
        name: `مادة ${i + 1}`,
        kind: "subject",
        parent_id: "g4",
        sort_order: i,
        hidden: i === 2, // hide sub-3
      })
    );
    const lesson = makeFolder({
      id: "les-1",
      name: "الدرس الأول",
      kind: "unit",
      parent_id: "sub-1",
    });

    const result = selectWorldSubjects([grade, ...subjects, lesson]);
    expect(result.activeGrade?.id).toBe("g4");
    expect(result.totalSubjects).toBe(9); // 10 - 1 hidden
    expect(result.subjects).toHaveLength(9);
    expect(result.overflowCount).toBe(0);
    expect(result.subjects.some((s) => s.id === "sub-3")).toBe(false);
    expect(result.subjects.some((s) => s.id === "les-1")).toBe(false);
  });

  it("falls back to top-level folder when grade has no children, and handles empty list", () => {
    const solo = makeFolder({ id: "top-1", name: "العلوم", kind: "subject", parent_id: null });
    const res = selectWorldSubjects([solo]);
    expect(res.activeGrade?.id).toBe("top-1");
    expect(res.subjects.map((s) => s.id)).toEqual(["top-1"]);
    expect(res.overflowCount).toBe(0);

    const empty = selectWorldSubjects([]);
    expect(empty.activeGrade).toBeNull();
    expect(empty.subjects).toEqual([]);
    expect(empty.totalSubjects).toBe(0);
  });
});

describe("courtyard movement and door layout math", () => {
  it("clamps coordinates inside courtyard bounds including NaN/Infinity", () => {
    expect(clampToCourtyard({ x: -20, y: 10 })).toEqual({
      x: COURTYARD_BOUNDS.minX,
      y: COURTYARD_BOUNDS.minY,
    });
    expect(clampToCourtyard({ x: 150, y: 120 })).toEqual({
      x: COURTYARD_BOUNDS.maxX,
      y: COURTYARD_BOUNDS.maxY,
    });
    expect(clampToCourtyard({ x: Number.NaN, y: Number.POSITIVE_INFINITY })).toEqual({
      x: DEFAULT_CHARACTER_POS.x,
      y: DEFAULT_CHARACTER_POS.y,
    });
  });

  it("computes valid in-bounds RTL door positions for 1..8 subjects", () => {
    expect(computeDoorLayout(0)).toEqual([]);
    for (let count = 1; count <= MAX_WORLD_DOORS; count++) {
      const slots = computeDoorLayout(count);
      expect(slots).toHaveLength(count);
      expect(slots[0].rowCount).toBe(count <= 4 ? 1 : 2);
      for (const slot of slots) {
        expect(slot.xPct).toBeGreaterThanOrEqual(10);
        expect(slot.xPct).toBeLessThanOrEqual(90);
        expect(slot.standPoint.x).toBeGreaterThanOrEqual(COURTYARD_BOUNDS.minX);
        expect(slot.standPoint.x).toBeLessThanOrEqual(COURTYARD_BOUNDS.maxX);
        expect(slot.standPoint.y).toBeGreaterThanOrEqual(COURTYARD_BOUNDS.minY);
        expect(slot.standPoint.y).toBeLessThanOrEqual(COURTYARD_BOUNDS.maxY);
      }
      if (count >= 2) {
        // RTL: col 0 is rightmost (larger xPct than col 1)
        expect(slots[0].xPct).toBeGreaterThan(slots[1].xPct);
      }
    }
  });

  it("computes walk plans with facing direction and respects reducedMotion", () => {
    const leftWalk = computeWalkPlan({ x: 60, y: 80 }, { x: 20, y: 70 });
    expect(leftWalk.facing).toBe("left");
    expect(leftWalk.durationMs).toBeGreaterThanOrEqual(200);
    expect(leftWalk.target).toEqual({ x: 20, y: 70 });

    const rightWalk = computeWalkPlan({ x: 20, y: 80 }, { x: 75, y: 80 });
    expect(rightWalk.facing).toBe("right");

    const reduced = computeWalkPlan(
      { x: 20, y: 80 },
      { x: 75, y: 80 },
      { reducedMotion: true }
    );
    expect(reduced.durationMs).toBe(0);
    expect(reduced.target).toEqual({ x: 75, y: 80 });

    const leftStep = stepPositionByKey({ x: 50, y: 75 }, "ArrowLeft", 6);
    expect(leftStep).toEqual({ pos: { x: 44, y: 75 }, facing: "left" });
    const upStep = stepPositionByKey({ x: 50, y: 65 }, "w", 10);
    expect(upStep?.pos.y).toBe(COURTYARD_BOUNDS.minY);
    expect(stepPositionByKey({ x: 50, y: 75 }, "Enter")).toBeNull();
  });
});

describe("school-world routes, classroom links, and isolation", () => {
  it("builds valid existing routes with from=school-world where required", () => {
    expect(SCHOOL_WORLD_ROUTE).toBe("/school-world");
    expect(NORMAL_HOME_ROUTE).toBe("/");
    expect(ALL_SUBJECTS_ROUTE).toBe("/?tab=subjects");
    expect(schoolWorldFolderHref("sub-sci")).toBe("/folder/sub-sci?from=school-world");
    expect(schoolWorldSubjectQuizHref("sub-sci")).toBe("/play/sub-sci/subject-quiz");
    expect(isFromSchoolWorld("school-world")).toBe(true);
    expect(isFromSchoolWorld("other")).toBe(false);
    expect(isFromSchoolWorld(null)).toBe(false);

    const subject = makeFolder({
      id: "sub-sci",
      name: "العلوم",
      kind: "subject",
      questions_count: 8,
      cards_count: 4,
    });
    const l1 = makeFolder({ id: "u1", name: "التكيف والبقاء", kind: "unit", parent_id: "sub-sci", questions_count: 5 });
    const lHidden = makeFolder({ id: "u2", name: "درس مخفي", kind: "unit", parent_id: "sub-sci", hidden: true });

    const links = getClassroomLessonLinks([subject, l1, lHidden], subject);
    expect(links).toHaveLength(1);
    expect(links[0].href).toBe("/folder/u1?from=school-world");
    expect(links[0].isSubjectFallback).toBe(false);

    // Subject without child folders falls back to the subject folder itself
    const emptySub = makeFolder({ id: "sub-art", name: "الرسم", kind: "subject" });
    const fallbackLinks = getClassroomLessonLinks([emptySub], emptySub);
    expect(fallbackLinks).toHaveLength(1);
    expect(fallbackLinks[0].href).toBe("/folder/sub-art?from=school-world");
    expect(fallbackLinks[0].isSubjectFallback).toBe(true);

    // Actions only include valid modes for the folder
    const richActions = getClassroomActions(subject);
    expect(richActions.map((a) => a.href)).toEqual([
      "/play/sub-sci/subject-quiz",
      "/play/sub-sci/concept-cards",
      "/folder/sub-sci?from=school-world",
    ]);

    const emptyActions = getClassroomActions(emptySub);
    expect(emptyActions.map((a) => a.href)).toEqual([
      "/folder/sub-art?from=school-world",
    ]);
  });

  it("keeps home bundle free of SchoolWorldScene, wires folder back-link, and isolates parent/teacher/login", () => {
    const homePage = readProjectFile("src/app/page.tsx");
    const myStudyHome = readProjectFile("src/components/MyStudyHome.tsx");
    expect(homePage).not.toContain("SchoolWorldScene");
    expect(myStudyHome).not.toContain("SchoolWorldScene");

    const folderPage = readProjectFile("src/app/folder/[id]/page.tsx");
    expect(folderPage).toContain("isFromSchoolWorld");
    expect(folderPage).toContain("ارجع لعالم المدرسة");

    for (const rel of [
      "src/app/parent/page.tsx",
      "src/app/teacher/page.tsx",
      "src/app/login/page.tsx",
    ]) {
      const content = readProjectFile(rel);
      expect(content, rel).not.toContain("school-world");
      expect(content, rel).not.toContain("SchoolWorld");
    }
  });

  it("renders full-body legs & shoes in cartoon/anime themes (preserving black+emerald football outfit) and wires retro full-body + walk legs", () => {
    for (const theme of ["cartoon", "anime"] as const) {
      for (const character of ["boy", "girl"] as const) {
        const html = renderToStaticMarkup(
          React.createElement(ThemedRafiqArt, {
            theme,
            character,
            mood: "happy",
            fullBody: true,
          })
        );
        expect(html, `${theme}/${character}`).toContain(`data-full-body="${theme}"`);
        expect(html).toContain("rafiq-world-leg-left");
        expect(html).toContain("rafiq-world-leg-right");

        const ballHtml = renderToStaticMarkup(
          React.createElement(ThemedRafiqArt, {
            theme,
            character,
            mood: "happy",
            outfit: "outfit-ball",
            fullBody: true,
          })
        );
        expect(ballHtml).toContain('data-outfit-colors="black-green"');
        expect(ballHtml).toContain("#1B1E23");
        expect(ballHtml).toContain("#1FA87A");
      }
    }

    const avatarSrc = readProjectFile("src/components/learn/RafiqAvatar.tsx");
    expect(avatarSrc).toContain("RetroLowerBodySvg");
    expect(avatarSrc).toContain("rafiq-world-leg-left");
    expect(avatarSrc).toContain("rafiq-world-leg-right");

    const sceneSrc = readProjectFile("src/components/SchoolWorldScene.tsx");
    expect(sceneSrc).toContain("fullBody");
    expect(sceneSrc).toContain("data-char-walking");

    const cssSrc = readGlobalCss();
    expect(cssSrc).toContain("schoolWorldLegLeft");
    expect(cssSrc).toContain("schoolWorldLegRight");
  });
});
