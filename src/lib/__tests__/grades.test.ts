import { describe, expect, it } from "vitest";
import {
  COLLEGE_TYPES,
  GRADE_OPTIONS,
  MAIN_STAGE_CARDS,
  composeGradeValue,
  parseGrade,
} from "../grades";

describe("4-stage grade picker and university colleges", () => {
  it("defines the 4 main educational stages (ابتدائي، إعدادي، ثانوي، كلية أو جامعة)", () => {
    expect(MAIN_STAGE_CARDS.map((s) => s.label)).toEqual([
      "ابتدائي",
      "إعدادي",
      "ثانوي",
      "كلية أو جامعة",
    ]);
    for (const card of MAIN_STAGE_CARDS) {
      const opts = GRADE_OPTIONS.filter((o) => o.stage === card.stage);
      expect(opts.length, card.stage).toBeGreaterThanOrEqual(3);
    }
  });

  it("round-trips every preset college type with any university year cleanly", () => {
    expect(COLLEGE_TYPES.length).toBeGreaterThanOrEqual(10);
    for (const college of COLLEGE_TYPES) {
      const composed = composeGradeValue("سنة ثانية جامعة", college);
      expect(composed).toBe(`سنة ثانية ${college}`);
      const parsed = parseGrade(composed);
      expect(parsed.option?.stage).toBe("university");
      expect(parsed.option?.key).toBe("u2");
      expect(parsed.specialty).toBe(college);
    }
  });
});
