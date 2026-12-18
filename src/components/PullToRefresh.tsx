"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle, ArrowDown } from "lucide-react";

// سحب للتحديث بإحساس تطبيق أصلي: في الشاشات الرئيسية بس، ومن أعلى
// الصفحة بس، وما يتدخلش في سكرول المحتوى ولا شاشات الأسئلة.
const PULL_ROUTES = ["/", "/discover", "/library", "/daily-review", "/homework", "/kg"];
const THRESHOLD = 72;

export function PullToRefresh() {
  const pathname = usePathname();
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);
  const enabled = PULL_ROUTES.includes(pathname);

  useEffect(() => {
    if (!enabled) return;
    const onStart = (e: TouchEvent) => {
      startY.current = window.scrollY <= 0 ? e.touches[0].clientY : null;
    };
    const onMove = (e: TouchEvent) => {
      if (startY.current === null || refreshing) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy > 0 && window.scrollY <= 0) {
        setPull(Math.min(dy * 0.45, THRESHOLD + 24));
      } else {
        setPull(0);
      }
    };
    const onEnd = () => {
      if (pull >= THRESHOLD && !refreshing) {
        setRefreshing(true);
        router.refresh();
        window.setTimeout(() => {
          setRefreshing(false);
          setPull(0);
        }, 900);
      } else {
        setPull(0);
      }
      startY.current = null;
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [enabled, pull, refreshing, router]);

  if (!enabled || (pull <= 0 && !refreshing)) return null;
  const ready = pull >= THRESHOLD;
  return (
    <div
      aria-hidden="true"
      className="rafiq-pull-refresh"
      style={{ transform: `translate(-50%, ${Math.min(pull, THRESHOLD) - 44}px)` }}
    >
      {refreshing ? (
        <LoaderCircle className="w-[20px] h-[20px] animate-spin" />
      ) : (
        <ArrowDown
          className="w-[20px] h-[20px] transition-transform"
          style={{ transform: ready ? "rotate(180deg)" : undefined }}
        />
      )}
    </div>
  );
}
