import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

/**
 * صفحة المكتبة على الجوال: عنوان كتاب طويل من غير مسافات (اسم ملف)
 * كان بيفيض برّه الكارت ويوسّع الصفحة فتتحرك شمال ويمين، وكارت
 * واحد طويل لكل كتاب كان بيخلي السكرول ضخم. الحل: قفل أفقي على
 * html+body بـ clip، كسر العنوان الطويل، ورف كتب عمودين على الجوال.
 */
describe("library page fits the phone without sideways pan", () => {
  it("globals.css: overflow-x clip on html and body (RTL/TWA pan fix)", () => {
    const css = read("src/app/globals.css");
    expect(css.match(/overflow-x: clip;/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("library: compact 2-col shelf, titles wrap anywhere and clamp", () => {
    const page = read("src/app/library/page.tsx");
    expect(page).toContain("grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4");
    expect(page).toContain("line-clamp-2 [overflow-wrap:anywhere]");
    expect(page).not.toContain("grid grid-cols-1 md:grid-cols-2");
    // Pending-upload filename can be one long unbroken string too.
    expect(page).toContain("text-xs font-bold text-[#5C6370] [overflow-wrap:anywhere]");
  });

  it("stories: same long-title pattern wraps instead of overflowing", () => {
    expect(read("src/app/stories/page.tsx")).toContain(
      "min-w-0 [overflow-wrap:anywhere]"
    );
  });
});
