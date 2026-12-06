import assert from "node:assert/strict";
import test from "node:test";
import {
  parseDialogueTurns,
  splitTextForElevenLabs,
} from "../src/lib/elevenlabs-core.ts";
import { buildNaturalSummaryBlocks } from "../src/lib/summary-speech.ts";

test("splitTextForElevenLabs splits long Arabic/English text on sentence and word boundaries", () => {
  const short = "أهلاً يا بطل! النهارده هنتعلم درس جديد.";
  assert.deepEqual(splitTextForElevenLabs(short, 200), [short]);

  const sentence = "هذه جملة تعليمية واضحة للأطفال فيها English words جميلة جداً. ";
  const longText = sentence.repeat(12);
  const chunks = splitTextForElevenLabs(longText, 180);
  assert.ok(chunks.length >= 4);
  for (const c of chunks) {
    assert.ok(c.length <= 180, `chunk exceeded limit: ${c.length}`);
    assert.ok(c.length > 0);
  }
  assert.equal(
    chunks.join(" ").replace(/\s+/g, " "),
    longText.trim().replace(/\s+/g, " ")
  );
});

test("parseDialogueTurns parses and merges teacher and student lines cleanly", () => {
  const script = `
* **الأستاذ**: أهلاً يا سلمى! النهارده هنتكلم عن ecosystem.
الأستاذ: يعني النظام البيئي.
سلمى: واو يا أستاذ! يعني إيه بالظبط؟
- سلمى : ممكن مثال؟
الأستاذ: طبعاً يا بطلة، زي الصحراء أو النيل.
  `;
  const turns = parseDialogueTurns(script);
  assert.equal(turns.length, 3);
  assert.equal(turns[0].speaker, "teacher");
  assert.match(turns[0].text, /ecosystem.*النظام البيئي/);
  assert.equal(turns[1].speaker, "student");
  assert.match(turns[1].text, /واو يا أستاذ.*ممكن مثال؟/);
  assert.equal(turns[2].speaker, "teacher");
  assert.match(turns[2].text, /الصحراء/);
});

test("buildNaturalSummaryBlocks builds warm Egyptian blocks, converts math, and keeps inline English", () => {
  const blocks = buildNaturalSummaryBlocks({
    title: "Living Things & Ecosystem",
    content: {
      kind: "science",
      idea: "النظام البيئي `3 × 4 = 12` وكلمة ecosystem معناها البيئة.",
      vocab: [
        { word: "habitat", meaning: "الموطن الطبيعي", example: "The desert is a habitat." },
      ],
      rules: [
        { name: "المكونات", statement: "تتكوّن من كائنات حية وعناصر غير حية." },
      ],
      examples: [
        { problem: "مثال `10 + 5`", steps: ["نجمع الأرقام"], answer: "15" },
      ],
      mistakes: [
        { mistake: "الظن أن الصخور حية", correction: "الصخور عناصر غير حية" },
      ],
      check: [
        { question: "ما معنى habitat؟", answer: "الموطن الطبيعي" },
      ],
    },
  });

  const allText = blocks.map((b) => b.text).join("\n");
  assert.match(allText, /أهلاً يا بطل!/);
  assert.match(allText, /Living Things & Ecosystem/);
  assert.match(allText, /تلاتة ضرب اربعة يساوي اتناشر/);
  assert.match(allText, /habitat/);
  assert.match(allText, /عشرة زائد خمسة/);
  assert.match(allText, /خمستاشر/);

  const questionBlock = blocks.find((b) => b.text.includes("السؤال واحد:"));
  assert.ok(questionBlock, "check question block should exist");
  assert.ok(questionBlock.pauseAfterMs >= 2000);
  assert.equal(blocks[blocks.length - 1].pauseAfterMs, 0);
});
