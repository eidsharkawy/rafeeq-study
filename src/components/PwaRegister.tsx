"use client";

import { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { postToServiceWorker, registerOutboxSync } from "@/lib/pwa-client";

/**
 * Registers the service worker (production only), shows an offline banner, and
 * shows how many offline results are still waiting to sync. Queued results are
 * replayed by the SW on reconnect (online event, tab becoming visible, or
 * Background Sync where the browser supports it).
 */
export function PwaRegister() {
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    let onControllerChange: (() => void) | undefined;
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
      // A new service worker taking over means a new build was deployed
      // while this tab was open (or restored from a snapshot). Reload
      // once so the page itself — not just future navigations — runs
      // the new build; otherwise open/restored tabs keep rendering the
      // old shell indefinitely. Guarded against reload loops.
      const hadController = Boolean(navigator.serviceWorker.controller);
      onControllerChange = () => {
        if (!hadController) return;
        try {
          const KEY = "rafeeq-sw-reload-at";
          const last = Number(sessionStorage.getItem(KEY) || 0);
          if (Date.now() - last < 60_000) return;
          sessionStorage.setItem(KEY, String(Date.now()));
        } catch {
          /* sessionStorage unavailable: still reload once per event */
        }
        window.location.reload();
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    }
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "outbox" && typeof event.data.pending === "number") {
        setPending(event.data.pending);
        if (event.data.pending > 0) registerOutboxSync();
      }
    };
    navigator.serviceWorker?.addEventListener?.("message", onMessage);
    const update = () => {
      const isOff = !navigator.onLine;
      setOffline(isOff);
      if (!isOff) postToServiceWorker({ type: "flush" });
      postToServiceWorker({ type: "outbox-status" });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") update();
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener?.("message", onMessage);
      if (onControllerChange) {
        navigator.serviceWorker?.removeEventListener?.("controllerchange", onControllerChange);
      }
    };
  }, []);

  if (!offline && pending === 0) return null;
  return (
    <div className="no-print fixed top-2 inset-x-0 z-[70] flex justify-center pointer-events-none px-3">
      <div className="px-4 py-2 rounded-full bg-[#1F242B] text-[#FFFDF9] text-xs font-bold flex items-center gap-2 shadow-lg text-center">
        {offline ? <WifiOff className="w-4 h-4 shrink-0" /> : <RefreshCw className="w-4 h-4 shrink-0" />}
        <span>
          {offline
            ? "أنت أوفلاين — تقدر تذاكر الدروس والكروت اللي فتحتها قبل كده"
            : "النت رجع — بنزامن نتائجك المحفوظة"}
          {pending > 0 ? ` · ${pending} نتيجة مستنية المزامنة` : ""}
        </span>
      </div>
    </div>
  );
}
