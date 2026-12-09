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
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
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
