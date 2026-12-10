import { parseGrade } from "./grades";

/**
 * Display mode (phase 4): "kids" = bigger font and touch targets for
 * KG / primary children; "standard" = the normal, smaller layout for
 * preparatory and up. Auto-picked from the child's real grade_level,
 * with a manual «وضع الصغيرين» toggle saved per child (localStorage)
 * that always wins over the automatic choice.
 */

export type DisplayMode = "kids" | "standard";

export function parseDisplayModeOverride(raw: string | null | undefined): DisplayMode | null {
  return raw === "kids" || raw === "standard" ? raw : null;
}

export function resolveDisplayMode(
  gradeLevel: string | null | undefined,
  override?: DisplayMode | null
): DisplayMode {
  if (override === "kids" || override === "standard") return override;
  const stage = parseGrade(gradeLevel).option?.stage;
  return stage === "kg" || stage === "primary" ? "kids" : "standard";
}

export function displayModeStorageKey(childId: string | null | undefined): string {
  return `rafeeq-display-mode:${childId || "default"}`;
}

/**
 * UI density (UI review 2026-12-10): «بسيط» for younger children is not
 * just a bigger font — fewer cards on screen, core features first, the
 * rest folded behind one tap, bigger touch targets and text floor.
 * «كامل» for older children keeps the full density. Derived from the
 * same display mode so the existing «وضع الصغيرين» toggle (auto from
 * grade, manual override saved per child) drives both.
 */
export type UiDensity = "simple" | "full";

export function resolveUiDensity(
  gradeLevel: string | null | undefined,
  override?: DisplayMode | null
): UiDensity {
  return resolveDisplayMode(gradeLevel, override) === "kids" ? "simple" : "full";
}

/** How many of today's tasks stay unfolded before «باقي مهام النهارده». */
export function visibleTaskLimit(density: UiDensity): number {
  return density === "simple" ? 3 : 6;
}
