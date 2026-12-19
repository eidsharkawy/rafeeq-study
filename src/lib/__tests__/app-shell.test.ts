import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

/**
 * Tablet/desktop app shell (approved prototype generalized
 * 2026-12-18): from 560px up the kid shell uses side navigation —
 * an icon rail on tablets and a full sidebar on laptops — the
 * website header and bottom nav hide, the main column fills the
 * width, question/exam screens run full-screen, and folder pages
 * become master-detail. Phones keep the bottom-nav design. The
 * threshold was 768px at first, but real tablets in portrait (and
 * foldables) report ~590–750px CSS viewports and kept the phone
 * chrome — lowered to 560px after Abu Hazem's video proof.
 */
describe("tablet/desktop app shell", () => {
  it("AppShell renders a sidenav with the seven items", () => {
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toContain("rafiq-sidenav");
    expect(shell).toContain("rafiq-shell-app");
    for (const label of ["مذاكرتي", "حل الواجب", "مراجعة اليوم", "اكتشف", "المكتبة", "تقدمي", "إعداداتي"]) {
      expect(shell).toContain(label);
    }
    // The phone bottom nav stays in place for small screens.
    expect(shell).toContain("rafiq-bottom-nav");
    expect(shell).toContain("rafiq-sidenav-label");
  });

  it("AppShell sidenav carries the «أدوات المذاكرة» tools group", () => {
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toContain("أدوات المذاكرة");
    expect(shell).toContain("rafiq-sidenav-tools");
    for (const label of ["بنك الأخطاء", "خطة المذاكرة", "مؤقت التركيز", "تحدي اليوم", "سجلي", "اللعبة 3D"]) {
      expect(shell).toContain(label);
    }
    for (const href of ["/mistakes", "/exam-plan", "/focus-timer", "/challenges", "/my-history", "/game3d-golden/"]) {
      expect(shell).toContain(href);
    }
    expect(shell).not.toContain("school-world");
    expect(shell).not.toContain("عالم المدرسة");
  });

  it("app-shell.css: rail at 560, sidebar at 1280, chrome hidden", () => {
    const css = read("src/app/app-shell.css");
    expect(css).toContain("@media (min-width: 560px)");
    expect(css).toContain("@media (min-width: 1280px)");
    expect(css).toContain(".rafiq-shell-app .rafiq-topbar");
    expect(css).toContain(".rafiq-shell-app .rafiq-bottom-nav");
    expect(css).toContain("width: 84px");
    expect(css).toContain("width: 240px");
    expect(css).toContain("margin-inline-start: 84px");
    expect(css).toContain("margin-inline-start: 240px");
    // Main width shrinks by the sidenav width, or the 100%-wide main
    // overflows past the inline-end edge and clips content.
    expect(css).toContain("width: calc(100% - 84px)");
    expect(css).toContain("width: calc(100% - 240px)");
    // Parent shell is out of scope: every chrome rule is scoped to
    // the kid shell class.
    expect(css).not.toContain(".rafiq-shell .rafiq-topbar");
  });

  it("question/exam screens are full-screen with no shell chrome", () => {
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toContain("rafiq-shell-full");
    expect(shell).toContain('"/play/"');
    expect(shell).toContain('"/exam/"');
    expect(shell).toContain('"/exam-simulator"');
    const css = read("src/app/app-shell.css");
    expect(css).toContain(".rafiq-shell-full .rafiq-sidenav");
  });

  it("folder pages use the master-detail layout hooks", () => {
    const folder = read("src/app/folder/[id]/page.tsx");
    expect(folder).toContain("rafiq-folder-layout");
    expect(folder).toContain("rafiq-folder-side");
    const css = read("src/app/app-shell.css");
    expect(css).toContain(".rafiq-folder-layout:has(> .rafiq-folder-side)");
    expect(css).toContain("position: sticky");
  });

  it("top row: back button and plan banner share one slim row INSIDE main", () => {
    const shell = read("src/components/AppShell.tsx");
    expect(shell).toContain("rafiq-top-row");
    // Banner outside <main> lost the sidebar offset and clipped on the right.
    expect(shell.indexOf("<main")).toBeLessThan(shell.indexOf("<PlanBanner"));
    const back = read("src/components/BackButton.tsx");
    expect(back).toContain("min-h-[38px]");
    const plan = read("src/components/StudyPlanCard.tsx");
    expect(plan).toContain("flex-1 min-w-0");
  });

  it("video fixes: session fullscreen, tools flyout, Arabic DateField", () => {
    const css = read("src/app/app-shell.css");
    expect(css).toContain("body.rafiq-session-live .rafiq-sidenav");
    expect(css).toContain(".rafiq-sidenav-tools-list");
    expect(css).toContain("position: fixed");
    const arena = read("src/components/learn/BattleArena.tsx");
    expect(arena).toContain("rafiq-session-live");
    expect(read("src/components/DateField.tsx")).toContain("يناير");
  });
});
