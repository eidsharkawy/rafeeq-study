import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

/**
 * Tablet/desktop app shell (approved prototype generalized
 * 2026-12-18): from 768px up the kid shell uses side navigation —
 * an icon rail on tablets and a full sidebar on laptops — the
 * website header and bottom nav hide, the main column fills the
 * width, question/exam screens run full-screen, and folder pages
 * become master-detail. Phones keep the bottom-nav design.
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

  it("app-shell.css: rail at 768, sidebar at 1280, chrome hidden", () => {
    const css = read("src/app/app-shell.css");
    expect(css).toContain("@media (min-width: 768px)");
    expect(css).toContain("@media (min-width: 1280px)");
    expect(css).toContain(".rafiq-shell-app .rafiq-topbar");
    expect(css).toContain(".rafiq-shell-app .rafiq-bottom-nav");
    expect(css).toContain("width: 84px");
    expect(css).toContain("width: 240px");
    expect(css).toContain("margin-inline-start: 84px");
    expect(css).toContain("margin-inline-start: 240px");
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
});
