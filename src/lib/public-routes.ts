/**
 * Public routes that must remain accessible without an active student session.
 * `/teacher` is included so when the teacher-classes flag is ON, clicking
 * «للمدرسين» reaches the teacher login screen instead of being intercepted by
 * StudentLoginGate.
 */
const PUBLIC_AUTH_PREFIXES = [
  "/parent",
  "/teacher",
  "/login",
  "/privacy",
  "/terms",
  "/delete-account",
  "/offline",
] as const;

export function isPublicAuthRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const clean = pathname.split("?")[0];
  return PUBLIC_AUTH_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  );
}

/**
 * Show the «للمدرسين» entry on public login screens only when the
 * teacher-classes feature flag is enabled.
 */
export function shouldShowTeacherEntry(teacherClassesEnabled: boolean): boolean {
  return Boolean(teacherClassesEnabled);
}
