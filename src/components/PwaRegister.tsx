"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { postToServiceWorker } from "@/lib/pwa-client";

/** Registers the service worker (production only) and shows a small offline banner. */
export function PwaRegister() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    const update = () => {
      const isOff = !navigator.onLine;
      setOffline(isOff);
      if (!isOff) postToServiceWorker({ type: "flush" });
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div className="no-print fixed top-2 inset-x-0 z-[70] flex justify-center pointer-events-none">
      <div className="px-4 py-2 rounded-full bg-[#1F242B] text-[#FFFDF9] text-xs font-bold flex items-center gap-2 shadow-lg">
        <WifiOff className="w-4 h-4" />
        <span>أنت أوفلاين — تقدر تذاكر الكلمات اللي فتحتها قبل كده، والنتائج هتتحفظ لما النت يرجع</span>
      </div>
    </div>
  );
}
