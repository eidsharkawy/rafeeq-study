import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VILLAIN_TIERS } from "../battle-core";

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
 * مطاردة القط والفأر الكوميدية بدل معركة رفيق والشرير:
 * شخصيات أصلية، جري وخبطة وفرامل، ونفس قواعد الدم والمكافأة.
 */
describe("cat-and-mouse chase replaces the old battle", () => {
  const arena = read("src/components/learn/BattleArena.tsx");

  it("original mouse hero and Meshret the cat, no protected characters", () => {
    expect(arena).toContain("MouseArt");
    expect(arena).toContain("CatArt");
    expect(arena).toContain("مطاردة {heroName} و{villain.name}");
    for (const banned of ["توم وجيري", "Tom and Jerry", "<RafiqAvatar", "StickAndFist", "VillainArt"]) {
      expect(arena).not.toContain(banned);
    }
    // اسم مشرط الشرير كامل في كل المستويات، واللقب قطّي
    for (const tier of VILLAIN_TIERS) {
      expect(tier.name).toBe("مشرط الشرير");
      expect(tier.title).toContain("قط");
    }
    // روح رفيق: الكاب/الفيونكة/التاج المجهز بيتحرك مع الفأر
    expect(arena).toContain("hat-crown");
    expect(arena).toContain("useEquippedLook");
  });

  it("cartoon choreography: run cycle, dust, hammer bonk, skid brake, return", () => {
    for (const marker of [
      "data-leg", // رجول بتلف وقت الجري
      "data-dust", // غبار الجري
      "data-speedline",
      "data-hammer", // المطرقة في إيد الفأر
      "data-paw", // مخلب مشرط
      "data-bump", // الورم الكرتوني
      "data-impact", // انفجار الخبطة
      "data-flip", // لفّة الرجوع
      "chaseRun",
      "getBoundingClientRect", // مسافة الجري بتتقاس من الشاشة
      "prefers-reduced-motion",
    ]) {
      expect(arena, marker).toContain(marker);
    }
    // محدش بيختفي أو يقفز: مفيش إعادة تركيب بمفتاح الأنيميشن
    expect(arena).not.toContain("key={anim");
  });

  it("HP, reward, parent toggle and mute rules are unchanged", () => {
    expect(arena).toContain("applyBattleAnswer");
    expect(arena).toContain("/api/learn/battle");
    expect(arena).toContain("settings.battleEnabled");
    expect(arena).toContain("playChaseSound");
    expect(arena).toContain("!soundMuted");
    expect(arena).toContain('<NewBadge featureId="cat-mouse-chase" />');
    expect(read("src/components/parent/SettingsTab.tsx")).toContain("مطاردة القط والفأر في الأسئلة");
    expect(read("src/lib/tts.ts")).toContain("playChaseSound");
    expect(readGlobalCss()).toContain(".chase-victory");
  });
});
