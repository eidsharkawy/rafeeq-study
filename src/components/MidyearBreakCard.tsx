"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, Palmtree } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { MidyearChildPayload } from "@/lib/midyear-break";
import { AR_WEEKDAYS, weekdayOf } from "@/lib/midyear-break-core";

function dayLabel(day: string | null): string {
  if (!day) return "";
  const [, m, d] = day.split("-").map(Number);
  return `${AR_WEEKDAYS[weekdayOf(day)]} ${d}/${m}`;
}

/**
 * «خطة إجازة نصف السنة»: مراجعة خفيفة ٣ أيام في الأسبوع بعد الامتحانات.
 * قبل ٨ يناير بتظهر كخطة جاية من غير مجموعات، والجمعة وأيام الراحة مفيهاش حاجة،
 * ويوم المجموعة بيفتح مجموعة قصيرة. مفيش ضغط: اليوم اللي يفوت بيعدي عادي.
 */
/** Midyear-break payload for the active child (null while loading). */
export function useMidyearBreak(): MidyearChildPayload | null {
  const { activeChild } = useApp();
  const [loaded, setLoaded] = useState<{ childId: string | undefined; data: MidyearChildPayload } | null>(null);
  const data = loaded && loaded.childId === activeChild?.id ? loaded.data : null;

  useEffect(() => {
    let alive = true;
    const childId = activeChild?.id;
    fetch("/api/learn/midyear-break", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setLoaded({ childId, data: j }))
      .catch(() => alive && setLoaded(null));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);
  return data;
}

/** The card's Arabic explanation for the current break state. */
export function midyearMessage(data: MidyearChildPayload): string {
  const done = data.set?.status === "done";
  const daysLabel = data.settings.days.map((d) => AR_WEEKDAYS[d]).join(" و");
  return data.state === "upcoming"
    ? `بعد الامتحانات هنكمل على خفيف: مجموعة قصيرة ${daysLabel} بس، والجمعة إجازة دايمًا. أول مجموعة ${dayLabel(data.next_day)}.`
    : data.state === "friday"
      ? "النهارده الجمعة إجازة 🎉 مفيش مجموعة النهارده."
      : data.state === "rest"
        ? `النهارده راحة. مجموعتك الجاية ${dayLabel(data.next_day)}، ولو فاتك يوم عادي خالص — مفيش تعويض ولا خصم.`
        : done
          ? "برافو عليك 🎉 خلصت مجموعة الإجازة بتاعة النهارده. ارتاح بقى!"
          : `مجموعة خفيفة قصيرة (${data.set?.items.length ?? 0} أسئلة) من الحاجات اللي محتاجة تقوية. على مهلك، مفيش وقت ولا ضغط.`;
}

export function MidyearBreakCard() {
  const data = useMidyearBreak();

  if (!data || data.state === "disabled" || data.state === "ended") return null;

  const done = data.set?.status === "done";
  const message = midyearMessage(data);

  return (
    <section className="mb-6" data-testid="midyear-break-card">
      <div className="tactile-card rounded-3xl p-4 sm:p-5 border-2 border-[#146B5E]/20 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-extrabold text-[#1F242B]">
            <Palmtree className="w-5 h-5 text-[#146B5E]" />
            خطة إجازة نصف السنة
            <span className="text-xs font-bold text-[#5C6370]">٣ أيام في الأسبوع بس • الجمعة إجازة دايمًا</span>
          </h2>
          {data.state === "scheduled" &&
            (done ? (
              <span className="inline-flex items-center gap-1 text-sm font-bold text-[#146B5E]">
                <CheckCircle2 className="w-4 h-4" /> خلصت النهارده
              </span>
            ) : (
              <Link
                href="/midyear-break"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#146B5E] text-white text-sm font-bold px-4 py-2"
              >
                <CalendarCheck className="w-4 h-4" /> ابدأ على مهلك
              </Link>
            ))}
        </div>
        <p className="text-sm font-bold text-[#5C6370] leading-relaxed">{message}</p>
      </div>
    </section>
  );
}
