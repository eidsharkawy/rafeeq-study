import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("competition number labels", () => {
  it("distinguishes daily-challenge points from the weekly score out of 100", () => {
    const page = read("src/app/challenges/page.tsx");
    expect(page).toContain("ترتيب العيلة");
    expect(page).toContain("نتيجة الأسبوع من ١٠٠");
    expect(page).toContain("week_result");
    expect(page).toContain("نقاط تحدي اليوم الأسبوع ده");
    expect(page).toContain("إجمالي التحدي");
    expect(page).toContain("رقم تاني خالص");
  });

  it("labels week score, today points, and answered counts with their period", () => {
    expect(read("src/components/FamilyChallengeCard.tsx")).toContain("نقاط اليوم {s.today_points} من ١٠٠");
    expect(read("src/components/FamilyChallengeCard.tsx")).toContain("سؤال الأسبوع ده في");
    expect(read("src/components/SiblingCompetitionCard.tsx")).toContain("نتيجة الأسبوع من ١٠٠");
    expect(read("src/app/honor/page.tsx")).toContain("سؤال الأسبوع ده");
    expect(read("src/app/season/page.tsx")).toContain("نقطة بطولة الشهر");
    expect(read("src/app/season/page.tsx")).toContain("سؤال الشهر ده");
  });

  it("labels XP totals as cumulative, separate from weekly XP", () => {
    expect(read("src/components/GamificationPanel.tsx")).toContain("إجمالي XP من الأول");
    expect(read("src/app/my-history/page.tsx")).toContain("إجمالي XP من الأول");
    expect(read("src/app/my-history/page.tsx")).toContain("XP الأسبوع +");
  });
});
