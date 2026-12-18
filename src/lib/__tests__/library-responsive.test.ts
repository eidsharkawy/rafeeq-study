import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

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
 * صفحة المكتبة على الجوال: عنوان كتاب طويل من غير مسافات (اسم ملف)
 * كان بيفيض برّه الكارت ويوسّع الصفحة فتتحرك شمال ويمين، وكارت
 * واحد طويل لكل كتاب كان بيخلي السكرول ضخم. الحل: قفل أفقي على
 * html+body بـ clip، كسر العنوان الطويل. جرّبنا عمودين على الجوال
 * والمستخدم بعد المشاهدة فضّل كتاب واحد في كل سطر بعرض الشاشة.
 */
describe("library page fits the phone without sideways pan", () => {
  it("globals.css: overflow-x clip on html and body (RTL/TWA pan fix)", () => {
    const css = readGlobalCss();
    expect(css.match(/overflow-x: clip;/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("library: one book per row on phone, titles wrap anywhere and clamp", () => {
    const page = read("src/app/library/page.tsx");
    const css = read("src/app/mobile-screens.css");
    // Mobile-app redesign: one book per row on phone (grid 1 col),
    // two on tablet, three on large — in mobile-screens.css.
    expect(page).toContain('className="ms-book-grid"');
    expect(css).toContain(".ms-book-grid {");
    expect(css).toContain("grid-template-columns: minmax(0, 1fr);");
    expect(css).toContain("grid-template-columns: repeat(2, minmax(0, 1fr));");
    expect(page).toContain('className="ms-book-title ms-clamp2"');
    expect(css).toContain("overflow-wrap: anywhere;");
    expect(page).toContain('className="rafiq-library-actions ms-book-actions"');
    expect(page).toContain('aria-haspopup="menu"');
    expect(page).toContain("حل واجب منه");
    expect(page).toContain("{b.can_manage && (");
    expect(page).toContain('<span className="md:hidden">نزّل</span>');
    expect(readGlobalCss()).toContain(
      "body:has(.rafiq-library-actions) .rafiq-floating-companion"
    );
    expect(page).not.toContain("grid grid-cols-2 md:grid-cols-3");
    expect(page).toContain("[overflow-wrap:anywhere]");
  });

  it("stories: same long-title pattern wraps instead of overflowing", () => {
    expect(read("src/app/stories/page.tsx")).toContain(
      "min-w-0 [overflow-wrap:anywhere]"
    );
  });
});
