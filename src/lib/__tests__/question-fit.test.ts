import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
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
const readGlobalCss = () => GLOBAL_CSS_PARTS.map((p) => read(p)).join("\n");


/**
 * شاشات الأسئلة على قد الشاشة: معركة شريط صغير ثابت فوق،
 * اختيارات عمودين (تابلت/آيباد/لابتوب) وعمود مدمج (جوال)،
 * وزرار التالي ثابت تحت — من غير سكرول صفحة.
 */
describe("question screens fit the device height", () => {
  it("globals.css: qfit column on dvh, internal scroll only, next pinned", () => {
    const css = readGlobalCss();
    expect(css).toContain(".rafiq-qfit");
    expect(css).toContain("height: calc(100dvh - 176px)");
    // Next button sticks above the bottom nav after feedback appears.
    expect(css).toContain("bottom: calc(92px + env(safe-area-inset-bottom, 0px))");
    expect(css).toContain(".rafiq-q-scroll");
    expect(css).toContain("overflow-y: auto");
    expect(css).toContain(".rafiq-next-bar");
    expect(css).toContain("margin-top: auto");
    expect(css).toContain("body:has(.rafiq-qfit) .rafiq-q-head");
  });

  it("short phones (320x640): chrome + battle + card compress so options are not cut by the bottom nav", () => {
    const css = readGlobalCss();
    expect(css).toContain("@media (max-width: 639px) and (max-height: 720px)");
    expect(css).toContain("height: calc(100dvh - 172px)");
    expect(css).toContain(".rafiq-qfit .rafiq-battle-hero, .rafiq-qfit .rafiq-battle-foe { width: 32px; }");
    // Celebration modal fits a short viewport instead of clipping its button.
    const modal = read("src/components/RewardsCelebration.tsx");
    expect(modal).toContain("max-h-[calc(100dvh-32px)] overflow-y-auto");
    // Subject-page unit cards: 2 columns at lg so titles never stack word by word at 1024.
    const folder = read("src/app/folder/[id]/page.tsx");
    expect(folder).toContain("grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4");
  });

  it("cat-and-mouse chase is a compact strip with both HP bars between the runners", () => {
    const arena = read("src/components/learn/BattleArena.tsx");
    expect(arena).toContain("rafiq-battle-strip");
    expect(arena).not.toContain("max-w-[560px]");
    expect(arena).toContain("HpBar label={heroName}");
    expect(arena).toContain("HpBar label={villain.name}");
    // الاسم كامل من غير قص + الفأر والقط الأصليين والمطرقة في الإيد
    expect(arena).toContain("whitespace-nowrap");
    expect(arena).toContain("MouseArt");
    expect(arena).toContain("CatArt");
    expect(arena).toContain("data-hammer");
    expect(arena).toContain("scaleX(-1)");
  });

  it("shared choice questions: 2 columns from sm, 1 compact column on phones", () => {
    for (const rel of ["src/components/learn/ChoiceQuestion.tsx", "src/components/WowShared.tsx"]) {
      const src = read(rel);
      expect(src, rel).toContain("grid grid-cols-1 sm:grid-cols-2");
      expect(src, rel).toContain("rafiq-question-option");
      expect(src, rel).toContain("min-h-[52px]");
    }
    expect(read("src/components/learn/ChoiceQuestion.tsx")).toContain("rafiq-q-scroll");
  });

  it("every battle/question screen uses qfit + a pinned next bar", () => {
    const screens = [
      "src/app/daily-review/page.tsx",
      "src/app/focus-review/page.tsx",
      "src/app/bedtime-review/page.tsx",
      "src/app/mistakes/page.tsx",
      "src/app/saturday-test/page.tsx",
      "src/app/finals-revision/page.tsx",
      "src/app/midyear-break/page.tsx",
      "src/app/exam/[id]/page.tsx",
      "src/app/quizzes/[id]/page.tsx",
      "src/app/challenges/[id]/page.tsx",
      "src/components/games/SubjectQuizGame.tsx",
      "src/components/games/VocabMcqGame.tsx",
      "src/components/games/ListenPickGame.tsx",
    ];
    for (const rel of screens) {
      const src = read(rel);
      expect(src, rel).toContain("rafiq-qfit");
      expect(src, rel).toContain("rafiq-next-bar");
    }
  });
});

describe("KG and card games fit one screen (scroll fix 2026-12-13)", () => {
  it("KG playing stage is a qfit column: one-row chips, internal scroll only", () => {
    const runner = read("src/components/kg/KgUnitRunner.tsx");
    expect(runner).toContain("rafiq-qfit rafiq-kgfit");
    expect(runner).toContain("rafiq-kg-chips");
    expect(runner).toContain("rafiq-kg-playcard");
    expect(runner).toContain("rafiq-q-scroll");
    const css = readGlobalCss();
    expect(css).toContain(".rafiq-kg-chips");
    expect(css).toContain("flex-wrap: nowrap");
    expect(css).toContain("overflow-x: auto");
    // KG pictures/tiles scale with viewport height, not fixed huge px
    expect(css).toContain('[data-kg-illus="xl"]');
    expect(css).toContain("clamp(64px, 14dvh, 104px)");
    expect(read("src/components/kg/KgIllustration.tsx")).toContain("data-kg-illus={size}");
  });

  it("battle strip compacts on phone/tablet and shell compacts with it", () => {
    const css = readGlobalCss();
    expect(css).toContain("body:has(.rafiq-battle-strip) header > div { height: 52px; }");
    expect(css).toContain(".rafiq-battle-hero, .rafiq-battle-foe { width: clamp(36px, 8dvh, 56px); }");
    expect(css).toContain(".rafiq-battle-picker { display: none; }");
    const arena = read("src/components/learn/BattleArena.tsx");
    expect(arena).toContain("rafiq-battle-hero");
    expect(arena).toContain("rafiq-battle-foe");
    expect(arena).toContain("rafiq-battle-picker");
  });

  it("card/match/memory/times games use qfit with pinned or internal-scroll areas", () => {
    for (const rel of [
      "src/components/games/ConceptCardsGame.tsx",
      "src/components/games/FlashcardsGame.tsx",
      "src/components/games/MatchPairsGame.tsx",
      "src/components/games/MemoryFlipGame.tsx",
      "src/components/times/QuizRunner.tsx",
    ]) {
      expect(read(rel), rel).toContain("rafiq-qfit");
    }
    expect(read("src/components/games/ConceptCardsGame.tsx")).toContain("rafiq-next-bar");
    expect(read("src/components/games/FlashcardsGame.tsx")).toContain("rafiq-next-bar");
    expect(read("src/components/games/MatchPairsGame.tsx")).toContain("rafiq-q-scroll");
    expect(read("src/components/games/MemoryFlipGame.tsx")).toContain("rafiq-q-scroll");
  });

  it("trace/handwriting canvases are capped by viewport height on phone/tablet", () => {
    expect(read("src/components/kg/KgTraceActivity.tsx")).toContain("window.innerHeight * 0.42");
    expect(read("src/components/kg/KgHandwritingStudio.tsx")).toContain("window.innerHeight * 0.44");
  });
});
