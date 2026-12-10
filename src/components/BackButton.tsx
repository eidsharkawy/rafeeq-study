"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import {
  consumeBackHandler,
  hasPreviousInApp,
  nextNavStack,
  parentPathFor,
  shouldShowBack,
} from "@/lib/back-nav";

const STACK_KEY = "rafiq-nav-stack";

function readStack(): string[] {
  try {
    const raw = sessionStorage.getItem(STACK_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

function writeStack(stack: string[]) {
  try {
    sessionStorage.setItem(STACK_KEY, JSON.stringify(stack));
  } catch {
    // التخزين غير متاح: الرجوع للأب الطبيعي يظل يعمل كبديل.
  }
}

/**
 * زرار «رجوع» الموحّد: ثابت المكان أعلى محتوى كل صفحة فرعية.
 * - حالة داخلية مفتوحة (قصة مثلاً): أول ضغطة تقفلها وترجع للقائمة.
 * - غير كده: خطوة واحدة لورا في تاريخ التنقل الفعلي، والضغط تاني
 *   يرجع خطوة كمان.
 * - مفيش تاريخ سابق داخل البرنامج (رابط مباشر): يرجع للأب الطبيعي
 *   للصفحة بـ replace حتى تفضل الخطوة اللي بعدها صحيحة.
 * مخفي في الرئيسية/الدخول وصفحات الطباعة والشهادات، ومخفي عند الطباعة.
 */
export function BackButton() {
  const pathname = usePathname() || "/";
  const router = useRouter();

  // تتبّع مسارات التنقل داخل الجلسة (يعمل حتى في الصفحات بلا زرار).
  useEffect(() => {
    writeStack(nextNavStack(readStack(), pathname));
  }, [pathname]);

  if (!shouldShowBack(pathname)) return null;

  const goBack = () => {
    if (consumeBackHandler()) return;
    const stack = readStack();
    if (hasPreviousInApp(stack, pathname)) {
      router.back();
      return;
    }
    const parent = parentPathFor(pathname);
    // استبدال قمة المكدّس بالأب حتى لا يرجع الزرار للصفحة الحالية تاني.
    writeStack([...stack.slice(0, -1), parent]);
    router.replace(parent);
  };

  return (
    <div className="rafiq-back-row no-print mb-[14px] flex">
      <button
        type="button"
        onClick={goBack}
        aria-label="رجوع خطوة لورا"
        data-testid="back-button"
        className="rafiq-back-btn inline-flex items-center gap-[6px] min-h-[48px] px-[16px] rounded-[16px] bg-[#FFFDF9] border-2 border-[#E4D9C8] shadow-[0_3px_0_0_#E4D9C8] text-[15px] font-extrabold text-[#1F242B] hover:border-[#C44A20]/50 active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
      >
        <ArrowRight className="w-[18px] h-[18px] shrink-0 text-[#C44A20]" aria-hidden="true" />
        <span>رجوع</span>
      </button>
    </div>
  );
}
