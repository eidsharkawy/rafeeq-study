"use client";

import { useEffect } from "react";
import { shouldReloadForBuild } from "@/lib/build-version";

const RELOAD_KEY = "rafeeq-build-reload-at";
const CHECK_INTERVAL_MS = 10 * 60_000;

/**
 * Keeps open/restored tabs on the current deploy. After a deploy, a
 * tab that was already open (or restored by the browser from a
 * snapshot) keeps running the old bundle — including the old shell —
 * until something reloads it. This guard polls /api/version when the
 * tab becomes visible/focused and every 10 minutes, and hard-reloads
 * once when the server build differs from the bundle's baked-in id.
 * Renders nothing.
 */
export function BuildUpdateGuard() {
  useEffect(() => {
    const clientBuildId = process.env.NEXT_PUBLIC_BUILD_ID;
    if (!clientBuildId) return;
    let cancelled = false;

    const check = async () => {
      try {
        const res = await fetch(`/api/version?ts=${Date.now()}`, { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { buildId?: string };
        let lastReloadAt = 0;
        try {
          lastReloadAt = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        } catch {
          lastReloadAt = 0;
        }
        if (shouldReloadForBuild(clientBuildId, data.buildId, lastReloadAt, Date.now())) {
          try {
            sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          } catch {
            /* ignore: shouldReloadForBuild already rate-limits per tab session */
          }
          window.location.reload();
        }
      } catch {
        /* offline or transient: the next check retries */
      }
    };

    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
