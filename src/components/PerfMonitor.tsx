"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { SLOW_PAGE_MS } from "@/lib/perf-core";

/**
 * Lightweight client monitoring: reports slow page loads and uncaught
 * errors to /api/perf (route + timing/short message only, no personal
 * data) so the parent dashboard can flag repeated problems.
 */
export function PerfMonitor() {
  const pathname = usePathname();

  useEffect(() => {
    const started = performance.now();
    const timer = window.setTimeout(() => {
      const ms = performance.now() - started;
      // Only report when the page itself was slow to become interactive-ish:
      // long tasks after mount are a good proxy on kids' tablets.
      if (ms >= SLOW_PAGE_MS && document.visibilityState === "visible") {
        // Navigation timing for the initial load is the honest signal.
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        const loadMs = nav ? nav.loadEventEnd || nav.domContentLoadedEventEnd : 0;
        if (loadMs >= SLOW_PAGE_MS) {
          navigator.sendBeacon?.(
            "/api/perf",
            new Blob([JSON.stringify({ kind: "slow", route: pathname, ms: Math.round(loadMs) })], { type: "application/json" })
          );
        }
      }
    }, SLOW_PAGE_MS);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    const send = (message: string) => {
      try {
        navigator.sendBeacon?.(
          "/api/perf",
          new Blob(
            [JSON.stringify({ kind: "error", route: window.location.pathname, message: String(message).slice(0, 200) })],
            { type: "application/json" }
          )
        );
      } catch {
        /* monitoring must never break the app */
      }
    };
    const onError = (e: ErrorEvent) => send(e.message || "error");
    const onRejection = (e: PromiseRejectionEvent) =>
      send(e.reason instanceof Error ? e.reason.message : String(e.reason || "unhandled rejection"));
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
