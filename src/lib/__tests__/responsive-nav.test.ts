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
 * الناف السفلي + تجاوب الشاشات: الناف كروم ثابت بالبكسل (زي الهيدر)
 * عشان وضع الصغيرين وتكبير الخط ما ينفخوش التسميات في بعض على
 * الجوال، والخلايا متساوية، والتسمية الطويلة تلف على سطرين بدل
 * ما تتقص أو تتداخل.
 */
describe("bottom nav fits every phone width", () => {
  it("globals.css: equal grid cells, fixed-px label, wrap instead of clip", () => {
    const css = readGlobalCss();
    expect(css).toContain(".rafiq-bottom-nav {");
    expect(css).toContain("grid-auto-columns: minmax(0, 1fr)");
    // Nav really hides on xl (unlayered rule, xl:hidden alone loses).
    expect(css).toContain(".rafiq-bottom-nav { display: none; }");
    expect(css).toContain(".rafiq-bottom-nav-label {");
    expect(css).toContain("font-size: clamp(11px, 3.4vw, 13px)");
    expect(css).toContain("word-break: keep-all");
    // The old rem label inflated with kids mode / font scale and overlapped.
    expect(css).not.toContain("html[data-display-mode=\"kids\"] .rafiq-bottom-nav a span");
    expect(css).not.toContain("font-size: 0.9rem");
    // Comfortable touch target + clear active state, incl. dark mode.
    expect(css).toContain("min-height: 56px");
    expect(css).toContain(".rafiq-bottom-nav a[aria-current=\"page\"]");
    expect(css).toContain("html[data-theme=\"dark\"] .rafiq-bottom-nav a[aria-current=\"page\"]");
  });

  it("AppShell: dedicated label/badge classes, five kid items kept", () => {
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toContain("rafiq-bottom-nav-label");
    expect(shell).toContain("rafiq-bottom-nav-badge");
    expect(shell).toContain("rafiq-bottom-nav-icon");
    for (const label of ["مذاكرتي", "حل الواجب", "مراجعة اليوم", "اكتشف", "المكتبة"]) {
      expect(shell).toContain(`label: "${label}"`);
    }
    expect(shell).not.toContain("whitespace-nowrap\">{item.label}");
  });

  it("responsive safeguards: controls/media shrink, known rows wrap", () => {
    const css = readGlobalCss();
    expect(css).toContain("input, select, textarea { min-width: 0; max-width: 100%; }");
    expect(css).toContain("img, video, iframe, canvas { max-width: 100%; }");
    // Home sub-tabs share the row equally instead of overflowing at 320px.
    expect(read("src/components/MyStudyHome.tsx")).toContain("min-h-[44px] flex-1 items-center justify-center");
    // Code-entry / ask rows: the input shrinks, the button stays on screen.
    for (const rel of ["src/app/duel/page.tsx", "src/app/family-live/page.tsx", "src/app/voice-buddy/page.tsx"]) {
      expect(read(rel), rel).toContain("flex-1 min-w-0 rounded-2xl");
    }
    // Season standings and the KG header wrap on small phones.
    expect(read("src/app/season/page.tsx")).toContain("flex flex-wrap items-center gap-x-3");
    expect(read("src/app/kg/page.tsx")).toContain("flex flex-wrap items-center justify-between gap-3");
  });
});
