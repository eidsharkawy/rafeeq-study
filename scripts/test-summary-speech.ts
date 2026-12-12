import assert from "node:assert/strict";
import fs from "node:fs";
import { buildSummarySpeech, integerToArabicWords, numberToArabicWords, speakMathExpression, speechText } from "../src/lib/summary-speech.ts";

assert.equal(integerToArabicWords(25), "خمسة وعشرين");
assert.equal(integerToArabicWords(1952), "ألف وتسعمية و" + "اتنين وخمسين");
assert.equal(numberToArabicWords("3.5"), "تلاتة فاصلة خمسة");
assert.equal(speakMathExpression("3 × 4 = 12"), "تلاتة ضرب اربعة يساوي اتناشر");
assert.equal(speakMathExpression("-5 + 2"), "سالب خمسة زائد اتنين");
assert.equal(speakMathExpression("3/4"), "تلاتة على اربعة");
assert.equal(speakMathExpression("x²"), "س تربيع");
assert.equal(speakMathExpression("√16 = 4"), "الجذر التربيعي لـ ستاشر يساوي اربعة");
assert.match(speakMathExpression("[2, 5["), /الفترة من اتنين لخمسة، تشمل اتنين ومن غير خمسة/);
assert.match(speakMathExpression("3 كجم = 3 × 1000 جم"), /كيلوجرام.*ألف.*جرام/);

const file = process.argv[2];
if (file) {
  const rows = JSON.parse(fs.readFileSync(file, "utf8")) as Array<{ name: string; content_json: string }>;
  const pick = Number(process.argv[3] || 0);
  const row = rows[pick];
  const pieces = buildSummarySpeech({ title: row.name, content: JSON.parse(row.content_json) });
  console.log(pieces.length, "pieces,", speechText(pieces).length, "chars");
  console.log(JSON.stringify(pieces.slice(0, 40), null, 0));
}
console.log("summary-speech ok");
