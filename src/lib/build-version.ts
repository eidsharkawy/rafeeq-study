/**
 * Build-update decision, kept pure so it is unit-testable.
 *
 * The client bundle bakes in NEXT_PUBLIC_BUILD_ID at build time; the
 * server reports the build it is actually running from .next/BUILD_ID
 * via /api/version. When they differ, the tab is running an older
 * deploy (open tab, restored snapshot, stale service-worker shell) and
 * should hard-reload onto the new build — at most once per minute, so
 * a mismatched pair can never spin a reload loop.
 */
export const BUILD_RELOAD_MIN_INTERVAL_MS = 60_000;

export function shouldReloadForBuild(
  clientBuildId: string | undefined | null,
  serverBuildId: string | undefined | null,
  lastReloadAt: number,
  now: number
): boolean {
  if (!clientBuildId || !serverBuildId) return false;
  if (clientBuildId === serverBuildId) return false;
  return now - lastReloadAt >= BUILD_RELOAD_MIN_INTERVAL_MS;
}
