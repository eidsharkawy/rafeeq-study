import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteInText, batchByPageSpan, bookTextKey, buildUnitTexts, buildFactPrompt, mockFactVerdicts, parseFactVerdicts, parsePageChunks, selectPageText, summaryClaims } from "../src/lib/fact-check-core.ts";

test("page chunks parse, plain text becomes one chunk", () => {
  const c = parsePageChunks("(ص 3-10): أ\nب\n(ص 11): ج");
  assert.deepEqual(c.map((x) => [x.from, x.to, x.text]), [[3, 10, "أ\nب"], [11, 11, "ج"]]);
  assert.deepEqual(parsePageChunks("نص بدون صفحات").map((x) => x.from), [0]);
  assert.equal(parsePageChunks("").length, 0);
});

test("page text picks chunks near the items' pages and caps size", () => {
  const src = "(ص 1-2): بعيد\n(ص 20-21): فيليب الثاني وحد المدن\n(ص 22): الاسكندر\n(ص 90): اخر";
  const t = selectPageText([src], [21]);
  assert.match(t, /فيليب/);
  assert.match(t, /الاسكندر/);
  assert.doesNotMatch(t, /بعيد|اخر/);
  assert.match(selectPageText([src], []), /بعيد/);
  assert.ok(selectPageText(["(ص 1): " + "x".repeat(50000)], [1], 1000).length <= 1010);
});

test("verdicts are validated", () => {
  const v = parseFactVerdicts(JSON.stringify({ r: [{ i: 0, verdict: "contradicted", note: "n", correct: "فيليب" }, { i: 0, verdict: "unsupported" }, { i: 9, verdict: "contradicted" }, { i: 1, verdict: "ok" }] }), 2);
  assert.equal(v.length, 1);
  assert.equal(v[0].correct, "فيليب");
  assert.throws(() => parseFactVerdicts("", 1));
  assert.deepEqual(mockFactVerdicts(["a [[fact]]", "b", "c [[unsupported]]"]).map((x) => [x.i, x.verdict]), [[0, "contradicted"], [2, "unsupported"]]);
});

test("summary claims skip math worked examples", () => {
  const base = { idea: "فكرة", rules: [{ name: "ق", statement: "س" }], examples: [{ problem: "2+2", answer: "4" }], mistakes: [{ mistake: "m", correction: "c" }], check: [{ question: "q", answer: "a" }] };
  assert.equal(summaryClaims({ ...base, kind: "math" }).length, 4);
  assert.equal(summaryClaims({ ...base, kind: "social" }).length, 5);
  assert.match(buildFactPrompt({ subjectName: "دراسات", gradeLevel: "m2", pageText: "نص", items: ["x"] }), /\[0\] x/);
});

test("book key matches source names and stored titles", () => {
  assert.equal(bookTextKey("سلاح التلميذ - علوم - 4.pdf (ص 3-10)"), bookTextKey("سلاح التلميذ - علوم - 4"));
  assert.equal(bookTextKey("المعاصر_رياضيات_2.pdf"), bookTextKey("المعاصر رياضيات 2"));
});

test("full page text replaces the summary of a source only where pages are stored", () => {
  const pages = new Map([["book a", [{ page: 5, text: "نص كامل 5" }, { page: 6, text: "نص كامل 6" }]]]);
  const get = (k: string, a: number, b: number) => (pages.get(k) || []).filter((p) => p.page >= a && p.page <= b);
  const r = buildUnitTexts(
    [
      { source_name: "Book_A.pdf (ص 5-8)", summary_text: "(ص 5-8): ملخص" },
      { source_name: "other.pdf (ص 1-3)", summary_text: "(ص 1-3): ملخص آخر" },
      { source_name: "Book_A.pdf (ص 9-12) — مراجعات", summary_text: "(ص 9-12): مراجعة" },
    ],
    get
  );
  assert.deepEqual(r.texts, ["(ص 5): نص كامل 5", "(ص 6): نص كامل 6", "(ص 1-3): ملخص آخر", "(ص 9-12): مراجعة"]);
  assert.equal(r.fullPages, 2);
});

test("batches split by page span and line count", () => {
  const mk = (p: number) => ({ pages: [p], lines: ["x"] });
  const b = batchByPageSpan([mk(1), mk(2), mk(30), mk(31), mk(3)], 40, 8);
  assert.deepEqual(b.map((x) => x.map((i) => i.pages[0])), [[1, 2, 3], [30, 31]]);
  assert.equal(batchByPageSpan(Array.from({ length: 5 }, () => mk(1)), 2, 8).length, 3);
});

test("a contradiction needs a verbatim quote from the page text", () => {
  const page = "(ص 5): استقر فيليب الثاني المقدوني على عرش مقدونيا ووحّد المدن اليونانية.";
  assert.equal(quoteInText("وحد المدن اليونانية", page), true);
  assert.equal(quoteInText("الإسكندر وحد المدن", page), false);
  const raw = JSON.stringify({ r: [
    { i: 0, verdict: "contradicted", note: "n", correct: "فيليب", quote: "فيليب الثاني المقدوني على عرش مقدونيا" },
    { i: 1, verdict: "contradicted", note: "n", correct: "x", quote: "جملة مخترعة غير موجودة في الصفحة" },
    { i: 2, verdict: "contradicted", note: "n" },
  ] });
  const v = parseFactVerdicts(raw, 3, page);
  assert.deepEqual(v.map((x) => x.verdict), ["contradicted", "unsupported", "unsupported"]);
  assert.equal(parseFactVerdicts(raw, 3).filter((x) => x.verdict === "contradicted").length, 3);
});
