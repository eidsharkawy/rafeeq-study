import { describe, expect, it } from "vitest";
import { honorHighlightItems, honorHighlightKind, honorHighlights } from "../next-ten-core";
import { shortCoverTitle } from "../library-cover";

const EMOJI_RE = /[\p{Extended_Pictographic}]/u;

describe("retro cover fix round", () => {
  it("honorHighlights produces clean Arabic text without raw emojis and maps each row to a line-icon kind", () => {
    const full = honorHighlights({ answered: 75, accuracy: 93, activeDays: 5, badges: 6, streak: 7 });
    expect(full).toHaveLength(5);
    for (const line of full) {
      expect(EMOJI_RE.test(line)).toBe(false);
    }
    expect(full.map(honorHighlightKind)).toEqual([
      "answered",
      "accuracy",
      "days",
      "badges",
      "streak",
    ]);

    const items = honorHighlightItems({ answered: 5, accuracy: 60, activeDays: 1, badges: 0, streak: 1 });
    expect(items.map((x) => x.kind)).toEqual(["answered", "growth"]);
    for (const item of items) {
      expect(EMOJI_RE.test(item.text)).toBe(false);
    }

    const empty = honorHighlights({ answered: 0, accuracy: 0, activeDays: 0, badges: 0, streak: 0 });
    expect(empty).toHaveLength(1);
    expect(EMOJI_RE.test(empty[0])).toBe(false);
    expect(honorHighlightKind(empty[0])).toBe("fresh");
  });

  it("shortCoverTitle extracts readable short cover labels for library fallback covers", () => {
    expect(shortCoverTitle("اللغة العربية — القراءة والنحو للصف الرابع", "عربي")).toBe("اللغة العربية");
    expect(shortCoverTitle("Connect 4 — كتاب اللغة الإنجليزية (الترم الأول)", "إنجليزي")).toBe("Connect 4");
    expect(shortCoverTitle("الأضواء — الرياضيات للصف الرابع الابتدائي", "رياضيات")).toBe("الأضواء");
    expect(shortCoverTitle("   ", "علوم")).toBe("علوم");
    expect(shortCoverTitle("كتاب شامل ومفصل جدا في قواعد اللغة العربية الحديثة", "عربي").length).toBeLessThanOrEqual(22);
  });
});
