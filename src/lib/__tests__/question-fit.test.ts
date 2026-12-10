import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

/**
 * شاشات الأسئلة على قد الشاشة: معركة شريط صغير ثابت فوق،
 * اختيارات عمودين (تابلت/آيباد/لابتوب) وعمود مدمج (جوال)،
 * وزرار التالي ثابت تحت — من غير سكرول صفحة.
 */
describe("question screens fit the device height", () => {
  it("globals.css: qfit column on dvh, internal scroll only, next pinned", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain(".rafiq-qfit");
    expect(css).toContain("height: calc(100dvh - 184px)");
    // Next button sticks above the bottom nav after feedback appears.
    expect(css).toContain("bottom: calc(92px + env(safe-area-inset-bottom, 0px))");
    expect(css).toContain(".rafiq-q-scroll");
    expect(css).toContain("overflow-y: auto");
    expect(css).toContain(".rafiq-next-bar");
    expect(css).toContain("margin-top: auto");
    expect(css).toContain("body:has(.rafiq-qfit) .rafiq-q-head");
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
