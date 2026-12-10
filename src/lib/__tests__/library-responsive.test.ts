import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

/**
 * صفحة المكتبة على الجوال: عنوان كتاب طويل من غير مسافات (اسم ملف)
 * كان بيفيض برّه الكارت ويوسّع الصفحة فتتحرك شمال ويمين، وكارت
 * واحد طويل لكل كتاب كان بيخلي السكرول ضخم. الحل: قفل أفقي على
 * html+body بـ clip، كسر العنوان الطويل. جرّبنا عمودين على الجوال
 * والمستخدم بعد المشاهدة فضّل كتاب واحد في كل سطر بعرض الشاشة.
 */
describe("library page fits the phone without sideways pan", () => {
  it("globals.css: overflow-x clip on html and body (RTL/TWA pan fix)", () => {
    const css = read("src/app/globals.css");
    expect(css.match(/overflow-x: clip;/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("library: one book per row on phone, titles wrap anywhere and clamp", () => {
    const page = read("src/app/library/page.tsx");
    expect(page).toContain("grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4");
    expect(page).toContain("md:min-h-[40px] line-clamp-2 [overflow-wrap:anywhere]");
    // One compact action row (open + download icon + menu); homework /
    // edit / delete live in the upward menu, edit/delete still gated.
    expect(page).toContain('className="rafiq-library-actions relative flex');
    expect(page).toContain("aria-haspopup=\"menu\"");
    expect(page).toContain("حل واجب منه");
    expect(page).toContain("{b.can_manage && (");
    // Phone card is a compact horizontal row (cover beside title and
    // actions); tablet/desktop keep the vertical multi-column shelf,
    // and a lone book still spans two columns there.
    expect(page).toContain("flex flex-row gap-[10px]");
    expect(page).toContain('"md:col-span-2"');
    expect(page).toContain('"md:flex-col"');
    // Download is labelled on the phone now that the row is full width.
    expect(page).toContain('<span className="md:hidden">نزّل</span>');
    // Bottom padding clears the floating companion + bottom nav so the
    // last row's buttons are never covered.
    expect(page).toContain("pb-[104px] xl:pb-[72px]");
    expect(read("src/app/globals.css")).toContain(
      "body:has(.rafiq-library-actions) .rafiq-floating-companion"
    );
    expect(page).not.toContain("grid grid-cols-2 md:grid-cols-3");
    // Pending-upload filename can be one long unbroken string too.
    expect(page).toContain("text-xs font-bold text-[#5C6370] [overflow-wrap:anywhere]");
  });

  it("stories: same long-title pattern wraps instead of overflowing", () => {
    expect(read("src/app/stories/page.tsx")).toContain(
      "min-w-0 [overflow-wrap:anywhere]"
    );
  });
});
