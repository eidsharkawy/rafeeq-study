import { isPublicAuthRoute } from "./public-routes";

/**
 * Student visual themes: retro (default) / cartoon / anime.
 * Pure logic (no React, no DB) so it is easily unit-tested and shared
 * across client components, AppProvider, and server API routes.
 */
export type StudentThemeId = "retro" | "cartoon" | "anime";

export const STUDENT_THEME_IDS: readonly StudentThemeId[] = [
  "retro",
  "cartoon",
  "anime",
] as const;

export const DEFAULT_STUDENT_THEME: StudentThemeId = "retro";

export interface StudentThemeMeta {
  id: StudentThemeId;
  name: string;
  tagline: string;
  /** Four mini palette swatches shown on the settings preview card: [bg, primary, secondary, accent]. */
  swatches: readonly [string, string, string, string];
  /** Soft card preview stage backdrop in light mode. */
  previewBg: string;
  /** Preview stage border tint. */
  previewBorder: string;
}

export const STUDENT_THEMES: readonly StudentThemeMeta[] = [
  {
    id: "retro",
    name: "ريترو",
    tagline: "الشكل الكلاسيكي الدافئ",
    swatches: ["#FAF6EE", "#C44A20", "#146B5E", "#E6A817"],
    previewBg: "#FAF6EE",
    previewBorder: "#E4D9C8",
  },
  {
    id: "cartoon",
    name: "كرتوني",
    tagline: "ألوان مبهجة وخطوط مرحة",
    swatches: ["#FFFDF0", "#D94A08", "#0D8577", "#FACC15"],
    previewBg: "#FFF8D6",
    previewBorder: "#2B3B59",
  },
  {
    id: "anime",
    name: "أنمي",
    tagline: "عيون لامعة وألوان حالمة",
    swatches: ["#F5F3FF", "#6240D9", "#D93678", "#38BDF8"],
    previewBg: "#EFEAFF",
    previewBorder: "#C4B5FD",
  },
] as const;

export function isStudentThemeId(value: unknown): value is StudentThemeId {
  return value === "retro" || value === "cartoon" || value === "anime";
}

/** Validate any server/client input against the 3 theme ids; invalid or missing => retro. */
export function parseStudentTheme(value: unknown): StudentThemeId {
  return isStudentThemeId(value) ? value : DEFAULT_STUDENT_THEME;
}

/** Per-student localStorage cache key (never shared across different students). */
export function studentThemeCacheKey(childId: string): string {
  return `rafiq-student-theme:${childId}`;
}

/**
 * Student themes apply only inside the student experience.
 * Parent dashboard, teacher routes, and public/login/legal pages stay retro.
 */
export function isStudentThemeScopedRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return !isPublicAuthRoute(pathname);
}

/**
 * Resolve the effective theme applied to `html[data-student-theme]` and character components.
 * Logged-out sessions and parent/public routes always resolve to `retro`.
 */
export function resolveEffectiveStudentTheme(params: {
  savedTheme: StudentThemeId;
  activeChildId: string | null | undefined;
  pathname: string | null | undefined;
}): StudentThemeId {
  if (!params.activeChildId) return DEFAULT_STUDENT_THEME;
  if (!isStudentThemeScopedRoute(params.pathname)) return DEFAULT_STUDENT_THEME;
  return parseStudentTheme(params.savedTheme);
}

/**
 * Optimistic theme switch with guaranteed rollback on save failure.
 * Used by AppProvider so the Settings UI applies immediately and reverts cleanly if saving fails.
 */
export async function applyStudentThemeSelection(params: {
  previous: StudentThemeId;
  next: unknown;
  apply: (theme: StudentThemeId) => void;
  save: (theme: StudentThemeId) => Promise<{ ok: boolean; confirmed?: unknown }>;
  isLatest?: () => boolean;
}): Promise<{ ok: boolean; theme: StudentThemeId; error?: string }> {
  const normalized = parseStudentTheme(params.next);
  const prev = parseStudentTheme(params.previous);
  const latest = params.isLatest ?? (() => true);
  params.apply(normalized);
  try {
    const res = await params.save(normalized);
    if (!res.ok) throw new Error("save_failed");
    const confirmed = parseStudentTheme(res.confirmed ?? normalized);
    if (latest()) params.apply(confirmed);
    return { ok: true, theme: confirmed };
  } catch {
    if (latest()) params.apply(prev);
    return {
      ok: false,
      theme: prev,
      error: "معرفناش نحفظ المظهر دلوقتي. جرّب تاني.",
    };
  }
}
