import { describe, expect, it } from "vitest";
import { splitStoryParagraphsToChunks } from "../tts-core";

describe("splitStoryParagraphsToChunks", () => {
  it("preserves every paragraph in strict sequential order without dropping any line", () => {
    const paragraphs = [
      "السطر الأول في القصة بيبدأ الصبح بدري.",
      "السطر التاني فيه أحداث جديدة ومغامرة ممتعة!",
      "السطر الأخير فيه النهاية السعيدة.",
    ];
    const chunks = splitStoryParagraphsToChunks(paragraphs, 220);
    expect(chunks.length).toBe(3);
    expect(chunks.map((c) => c.paragraphIndex)).toEqual([0, 1, 2]);
    expect(chunks.map((c) => c.text)).toEqual(paragraphs);
  });

  it("splits long Arabic and English paragraphs into <= 220-char chunks cleanly", () => {
    const longAr =
      "كان يا ما كان في غابة النجوم الواسعة طفل شجاع يحب القراءة كل يوم. " +
      "في يوم من الأيام وجد خريطة قديمة فيها ألغاز عن الحيوانات والأشجار والسماء، " +
      "وقرر يقرأ كل سطر فيها بتركيز شديد عشان يحل اللغز الأول. " +
      "بعدها فتح الباب السري ولقى مفاتيح المعرفة في انتظار أصحابه.";
    const longEn =
      "Once upon a time in a bright green valley, a curious child found a small glowing map. " +
      "Every single line on the map had a clue about animals, rivers, stars, and friendly trees. " +
      "Step by step, the child read the entire message from the very first sentence to the final word.";

    const chunks = splitStoryParagraphsToChunks([longAr, longEn], 220);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const c of chunks) {
      expect(c.text.length).toBeLessThanOrEqual(220);
    }
    expect(chunks[0].paragraphIndex).toBe(0);
    expect(chunks[chunks.length - 1].paragraphIndex).toBe(1);
    const reconstructedEn = chunks
      .filter((c) => c.paragraphIndex === 1)
      .map((c) => c.text)
      .join(" ");
    expect(reconstructedEn).toBe(longEn);
  });

  it("skips empty or punctuation-only lines cleanly", () => {
    const chunks = splitStoryParagraphsToChunks(["", "   ", "...", "كلمة واحدة مفيدة."], 220);
    expect(chunks).toEqual([{ paragraphIndex: 3, text: "كلمة واحدة مفيدة." }]);
  });
});
