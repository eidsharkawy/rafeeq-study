import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-student-themes-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import { getDisplayPrefs, setDisplayPrefs } from "../eight-ideas";
import {
  DEFAULT_STUDENT_THEME,
  STUDENT_THEMES,
  applyStudentThemeSelection,
  isStudentThemeId,
  isStudentThemeScopedRoute,
  parseStudentTheme,
  resolveEffectiveStudentTheme,
  studentThemeCacheKey,
  type StudentThemeId,
} from "../student-themes";
import {
  ACCESSORY_ART,
  accessoryBox,
  anchorsFor,
  type RafiqCharacter,
  type RafiqMood,
} from "../rafiq-companion-core";
import { STORE_ITEMS } from "../next-ten-core";
import { OUTFIT_PALETTES, ThemedRafiqArt } from "../../components/learn/ThemedRafiqArt";
import { ThemedBattleHeroArt } from "../../components/learn/BattleCharacters";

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


describe("student theme validation and scoping", () => {
  it("validates theme ids and falls back to retro for missing or invalid values", () => {
    expect(DEFAULT_STUDENT_THEME).toBe("retro");
    expect(STUDENT_THEMES.map((t) => t.id)).toEqual(["retro", "cartoon", "anime"]);
    expect(isStudentThemeId("retro")).toBe(true);
    expect(isStudentThemeId("cartoon")).toBe(true);
    expect(isStudentThemeId("anime")).toBe(true);
    expect(isStudentThemeId("neon")).toBe(false);
    expect(isStudentThemeId("")).toBe(false);
    expect(isStudentThemeId(null)).toBe(false);

    expect(parseStudentTheme("retro")).toBe("retro");
    expect(parseStudentTheme("cartoon")).toBe("cartoon");
    expect(parseStudentTheme("anime")).toBe("anime");
    expect(parseStudentTheme("invalid")).toBe("retro");
    expect(parseStudentTheme(undefined)).toBe("retro");
    expect(parseStudentTheme(null)).toBe("retro");
    expect(parseStudentTheme(123)).toBe("retro");
  });

  it("scopes student themes to student routes only; parent, public, and logged-out stay retro", () => {
    for (const studentRoute of ["/", "/levels", "/store", "/library", "/play/u1/quiz", "/kg"]) {
      expect(isStudentThemeScopedRoute(studentRoute), studentRoute).toBe(true);
      expect(
        resolveEffectiveStudentTheme({
          savedTheme: "anime",
          activeChildId: "child-a",
          pathname: studentRoute,
        })
      ).toBe("anime");
    }

    for (const nonStudentRoute of [
      "/parent",
      "/parent?tab=children",
      "/login",
      "/teacher",
      "/privacy",
      "/terms",
      "/delete-account",
      "/offline",
    ]) {
      expect(isStudentThemeScopedRoute(nonStudentRoute), nonStudentRoute).toBe(false);
      expect(
        resolveEffectiveStudentTheme({
          savedTheme: "cartoon",
          activeChildId: "child-a",
          pathname: nonStudentRoute,
        })
      ).toBe("retro");
    }

    // Logged out / no active child always returns to retro
    expect(
      resolveEffectiveStudentTheme({
        savedTheme: "anime",
        activeChildId: "",
        pathname: "/",
      })
    ).toBe("retro");

    // Per-student cache keys never collide across children
    expect(studentThemeCacheKey("child-a")).not.toBe(studentThemeCacheKey("child-b"));
  });
});

describe("per-student persistence round-trip", () => {
  it("persists studentTheme independently per student without cross-student bleed", () => {
    // Ensure DB initialized
    getDb();

    // Brand-new students default to retro
    expect(getDisplayPrefs("student-a").studentTheme).toBe("retro");
    expect(getDisplayPrefs("student-b").studentTheme).toBe("retro");

    // Student A switches to cartoon -> Student B stays retro
    const savedA = setDisplayPrefs("student-a", { studentTheme: "cartoon", theme: "dark" });
    expect(savedA.studentTheme).toBe("cartoon");
    expect(savedA.theme).toBe("dark");
    expect(getDisplayPrefs("student-a").studentTheme).toBe("cartoon");
    expect(getDisplayPrefs("student-b").studentTheme).toBe("retro");
    expect(getDisplayPrefs("student-b").theme).toBe("light");

    // Student B switches to anime -> Student A remains cartoon
    setDisplayPrefs("student-b", { studentTheme: "anime", character: "girl" });
    expect(getDisplayPrefs("student-b")).toMatchObject({
      studentTheme: "anime",
      character: "girl",
      theme: "light",
    });
    expect(getDisplayPrefs("student-a")).toMatchObject({
      studentTheme: "cartoon",
      theme: "dark",
    });

    // Updating another pref does not wipe studentTheme
    setDisplayPrefs("student-a", { fontScale: "large" });
    expect(getDisplayPrefs("student-a")).toMatchObject({
      studentTheme: "cartoon",
      theme: "dark",
      fontScale: "large",
    });

    // Invalid theme value falls back to retro
    const sanitized = setDisplayPrefs("student-b", {
      studentTheme: "unknown-style" as unknown as StudentThemeId,
    });
    expect(sanitized.studentTheme).toBe("retro");
    expect(getDisplayPrefs("student-b").studentTheme).toBe("retro");
  });
});

describe("settings selection applies immediately, saves, and reverts on failure", () => {
  it("applies optimistically and confirms on successful save", async () => {
    const timeline: StudentThemeId[] = [];
    const res = await applyStudentThemeSelection({
      previous: "retro",
      next: "cartoon",
      apply: (t) => timeline.push(t),
      save: async (t) => ({ ok: true, confirmed: t }),
    });
    expect(res).toEqual({ ok: true, theme: "cartoon" });
    expect(timeline).toEqual(["cartoon", "cartoon"]);
  });

  it("applies immediately then reverts to previous theme with Arabic error on save failure", async () => {
    const timeline: StudentThemeId[] = [];
    const res = await applyStudentThemeSelection({
      previous: "cartoon",
      next: "anime",
      apply: (t) => timeline.push(t),
      save: async () => ({ ok: false }),
    });
    expect(res.ok).toBe(false);
    expect(res.theme).toBe("cartoon");
    expect(res.error).toBeTruthy();
    expect(/[\u0600-\u06FF]/.test(res.error!)).toBe(true);
    expect(timeline).toEqual(["anime", "cartoon"]);
  });

  it("reverts cleanly when save throws a network error", async () => {
    const timeline: StudentThemeId[] = [];
    const res = await applyStudentThemeSelection({
      previous: "anime",
      next: "retro",
      apply: (t) => timeline.push(t),
      save: async () => {
        throw new Error("network down");
      },
    });
    expect(res.ok).toBe(false);
    expect(res.theme).toBe("anime");
    expect(timeline).toEqual(["retro", "anime"]);
  });
});

describe("cartoon and anime SVG characters, expressions, outfits, and accessories", () => {
  const themes: Array<"cartoon" | "anime"> = ["cartoon", "anime"];
  const genders: RafiqCharacter[] = ["boy", "girl"];
  const moods: RafiqMood[] = ["thinking", "happy", "sad"];

  it("renders original inline SVG for cartoon and anime boy/girl across every mood without retro fallback", () => {
    for (const theme of themes) {
      for (const character of genders) {
        for (const mood of moods) {
          const html = renderToStaticMarkup(
            React.createElement(ThemedRafiqArt, { theme, character, mood })
          );
          expect(html, `${theme}/${character}/${mood}`).toContain("<svg");
          expect(html).not.toContain("<img");
          expect(html).toContain(`data-character-art="${theme}"`);
          expect(html).toContain(`data-character-gender="${character}"`);
          expect(html).toContain(`data-character-mood="${mood}"`);
          expect(html).toContain(`data-expression="${mood}"`);
          if (mood === "thinking") {
            expect(html).toContain('data-prop="thought-bubble"');
            expect(html).toContain('data-pose="thinking-hand"');
          }
          if (mood === "happy") {
            expect(html).toContain('data-pose="happy-wave"');
          }
          if (mood === "sad") {
            expect(html).toContain('data-pose="sad-arms"');
          }
        }
      }
      // Boy vs girl have distinct silhouette/hair markers (not a mere recolor)
      const boyHtml = renderToStaticMarkup(
        React.createElement(ThemedRafiqArt, { theme, character: "boy", mood: "happy" })
      );
      const girlHtml = renderToStaticMarkup(
        React.createElement(ThemedRafiqArt, { theme, character: "girl", mood: "happy" })
      );
      if (theme === "cartoon") {
        expect(boyHtml).toContain('data-hair="cartoon-boy-curly"');
        expect(girlHtml).toContain('data-hair="cartoon-girl-braids"');
      } else {
        expect(boyHtml).toContain('data-hair="anime-boy-spiky"');
        expect(girlHtml).toContain('data-hair="anime-girl-front"');
      }
    }
  });

  it("renders store outfits including exact black/green football shirt in cartoon and anime", () => {
    for (const theme of themes) {
      for (const character of genders) {
        const ballHtml = renderToStaticMarkup(
          React.createElement(ThemedRafiqArt, {
            theme,
            character,
            mood: "happy",
            outfit: "outfit-ball",
          })
        );
        expect(ballHtml).toContain('data-outfit="outfit-ball"');
        expect(ballHtml).toContain('data-outfit-colors="black-green"');
        expect(ballHtml).toContain(OUTFIT_PALETTES["outfit-ball"].base);
        expect(ballHtml).toContain(OUTFIT_PALETTES["outfit-ball"].trim);
        expect(ballHtml).toContain(OUTFIT_PALETTES["outfit-ball"].stripe);

        for (const outfit of ["outfit-rocket", "outfit-palette"]) {
          const outfitHtml = renderToStaticMarkup(
            React.createElement(ThemedRafiqArt, {
              theme,
              character,
              mood: "thinking",
              outfit,
            })
          );
          expect(outfitHtml).toContain(`data-outfit="${outfit}"`);
        }
      }
    }
  });

  it("anchors hats and glasses cleanly on cartoon and anime characters across all moods", () => {
    const wearables = STORE_ITEMS.filter((i) => i.slot === "hat" || i.slot === "glasses");
    for (const theme of themes) {
      for (const character of genders) {
        for (const mood of moods) {
          const a = anchorsFor(character, mood, theme);
          for (const item of wearables) {
            const box = accessoryBox(item.id, mood, character, theme);
            expect(box, `${theme}/${character}/${mood}/${item.id}`).not.toBeNull();
            for (const v of [box!.left, box!.top, box!.width, box!.height, box!.rotate]) {
              expect(Number.isFinite(v)).toBe(true);
            }
            if (ACCESSORY_ART[item.id].slot === "hat") {
              const gripY = box!.top + box!.height * ACCESSORY_ART[item.id].gripY;
              expect(Math.abs(gripY - a.foreheadY)).toBeLessThan(0.6);
            } else if (ACCESSORY_ART[item.id].slot === "glasses") {
              expect(Math.abs(box!.left + box!.width / 2 - a.eyes.cx)).toBeLessThan(0.6);
              expect(Math.abs(box!.top + box!.height / 2 - a.eyes.cy)).toBeLessThan(0.6);
            }
          }
        }
      }
    }
  });

  it("renders themed battle chase heroes with WAAPI markers and black/green football jersey", () => {
    for (const studentTheme of themes) {
      for (const girl of [false, true]) {
        const html = renderToStaticMarkup(
          React.createElement(ThemedBattleHeroArt, {
            studentTheme,
            girl,
            crown: true,
            dizzy: false,
            outfit: "outfit-ball",
          })
        );
        expect(html).toContain(`data-battle-hero-theme="${studentTheme}"`);
        expect(html).toContain('data-leg="front"');
        expect(html).toContain('data-leg="back"');
        expect(html).toContain("data-hammer");
        expect(html).toContain(OUTFIT_PALETTES["outfit-ball"].base);
        expect(html).toContain(OUTFIT_PALETTES["outfit-ball"].stripe);
      }
    }
  });
});

describe("CSS dark + theme combinations and settings UI wiring", () => {
  it("defines all 6 light/dark x theme combinations without breaking existing dark mode", () => {
    const css = readGlobalCss();
    expect(css).toContain('html[data-theme="dark"]');
    expect(css).toContain('html[data-student-theme="cartoon"]');
    expect(css).toContain('html[data-student-theme="cartoon"][data-theme="dark"]');
    expect(css).toContain('html[data-student-theme="anime"]');
    expect(css).toContain('html[data-student-theme="anime"][data-theme="dark"]');
  });

  it("sets both data-theme and data-student-theme on root element in AppProvider", () => {
    const provider = readProjectFile("src/components/AppProvider.tsx");
    expect(provider).toContain("document.documentElement.dataset.theme = theme");
    expect(provider).toContain("document.documentElement.dataset.studentTheme = studentTheme");
  });

  it("settings theme picker exposes accessible buttons, active label, and both characters per card", () => {
    const picker = readProjectFile("src/components/StudentThemePicker.tsx");
    expect(picker).toContain("مظهر رفيق");
    expect(picker).toContain("المستخدم الآن");
    expect(picker).toContain("aria-pressed={isActive}");
    expect(picker).toContain('character="boy"');
    expect(picker).toContain('character="girl"');
    expect(picker).toContain('role="alert"');
    expect(picker).toContain("min-h-[44px]");
    expect(picker).not.toContain("min-h-[92px]");
  });

  it("student settings/theme picker is reachable from header, progress tab, KG home, and Discover", () => {
    const shell = readProjectFile("src/components/AppShell.tsx");
    expect(shell).toContain('data-testid="student-settings-link-header"');
    expect(shell).toContain('href="/levels#student-settings"');
    const home = readProjectFile("src/components/MyStudyHome.tsx");
    expect(home).toContain('data-testid="student-settings-link-progress"');
    expect(home).toContain("إعداداتي ومظهر رفيق");
    const kg = readProjectFile("src/components/KgHomeCard.tsx");
    expect(kg).toContain('data-testid="student-settings-link-kg"');
    const levels = readProjectFile("src/app/levels/page.tsx");
    expect(levels).toContain('id="student-settings"');
    expect(levels).toContain('window.location.hash === "#student-settings"');
    // Settings/theme picker sits above the levels map so it is on the
    // first screen, not buried below the map and gamification panel.
    expect(levels.indexOf('id="student-settings"')).toBeLessThan(levels.indexOf("<LevelsMapCard"));
    const catalog = readProjectFile("src/lib/feature-catalog.ts");
    expect(catalog).toContain('id: "student-settings"');
    expect(catalog).toContain('href: "/levels#student-settings"');
  });

  it("gives cartoon a distinct pale-sky, sky-blue, coral, and yellow palette in light and dark without tangerine", () => {
    const css = readGlobalCss();
    const retroMeta = STUDENT_THEMES.find((t) => t.id === "retro")!;
    const cartoonMeta = STUDENT_THEMES.find((t) => t.id === "cartoon")!;
    const animeMeta = STUDENT_THEMES.find((t) => t.id === "anime")!;

    // Cartoon swatches are completely distinct from retro's cream/terracotta/teal/gold
    expect(cartoonMeta.swatches).toEqual(["#EBF7FF", "#0274BD", "#D92B4B", "#FACC15"]);
    expect(cartoonMeta.swatches.filter((c) => retroMeta.swatches.includes(c))).toEqual([]);
    expect(cartoonMeta.previewBg).toBe("#DFF2FF");
    // Retro and anime swatches remain unchanged
    expect(retroMeta.swatches).toEqual(["#FAF6EE", "#C44A20", "#146B5E", "#E6A817"]);
    expect(animeMeta.swatches).toEqual(["#F5F3FF", "#6240D9", "#D93678", "#38BDF8"]);

    const cartoonBlockStart = css.indexOf('html[data-student-theme="cartoon"]');
    const animeBlockStart = css.indexOf('html[data-student-theme="anime"]');
    const cartoonCss = css.slice(cartoonBlockStart, animeBlockStart);
    expect(cartoonCss).toContain("--bg-canvas: #ebf7ff");
    expect(cartoonCss).toContain("--accent-terracotta: #0274bd");
    expect(cartoonCss).toContain("--accent-teal: #d92b4b");
    expect(cartoonCss).toContain("--accent-terracotta: #0277c8");
    expect(cartoonCss).not.toContain("#d94a08");
    expect(cartoonCss).not.toContain("#fffdf0");
  });

  it("themes child avatar badge rings/art, removes overlapping duplicate question badge, and prevents companion bubble clipping", () => {
    const badgeSrc = readProjectFile("src/components/ChildAvatarBadge.tsx");
    expect(badgeSrc).toContain("data-avatar-theme={studentTheme}");
    expect(badgeSrc).toContain("#DFF2FF");
    expect(badgeSrc).toContain("#0274BD");
    expect(badgeSrc).toContain("#EFEAFF");
    expect(badgeSrc).toContain("#6240D9");

    const avatarSrc = readProjectFile("src/components/learn/RafiqAvatar.tsx");
    expect(avatarSrc).toContain("skipDuplicateChildBadge");
    expect(avatarSrc).toContain('effectiveTheme === "retro"');

    const companionSrc = readProjectFile("src/components/FloatingCompanion.tsx");
    expect(companionSrc).toContain("calc(100vw-24px)");
    expect(companionSrc).not.toContain("-top-3 -start-3");
  });
});
