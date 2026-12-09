"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, GraduationCap, Timer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { WowHeader, wowGet } from "@/components/WowShared";

interface Task { kind: string; title: string; minutes: number; href: string; reason: string }
interface Data {
  plan: { totalMinutes: number; load: string; loadNote: string; tasks: Task[] };
  override: { minutes: number; focus_subject_id: string; note: string };
  yesterdayAccuracy: number | null; isFriday: boolean;
}

/** «مدرس خصوصي مصغر»: a daily plan that adapts itself to yesterday's
 *  performance; the parent can see and edit it from the parent dashboard. */
function Inner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => { void wowGet("mini-tutor").then((j) => j && setData(j)); }, [activeChild?.id]);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <WowHeader Icon={GraduationCap} cls="bg-[#B85C38]/12 text-[#B85C38]" featureId="mini-tutor"
        title="مدرس خصوصي مصغر"
        sub="خطة مذاكرة النهارده بتتظبط لوحدها حسب أدائك امبارح وأضعف موادك وأخطائك" />
      {!data ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="mini-tutor-plan">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1.5 rounded-full bg-[#B85C38]/12 text-[#B85C38] font-extrabold text-sm inline-flex items-center gap-1.5">
              <Timer className="w-4 h-4" aria-hidden="true" /> خطة النهارده: {data.plan.totalMinutes} دقيقة
            </span>
            {data.yesterdayAccuracy !== null && (
              <span className="px-3 py-1.5 rounded-full bg-[#F2EADB] text-[#5C6370] font-extrabold text-sm">
                دقة امبارح: {data.yesterdayAccuracy}%
              </span>
            )}
            <span className="px-3 py-1.5 rounded-full bg-[#146B5E]/10 text-[#146B5E] font-extrabold text-sm">
              {data.plan.load === "light" ? "حمل خفيف" : data.plan.load === "challenge" ? "فيه تحدي" : "حمل متوازن"}
            </span>
          </div>
          <p className="font-bold text-[#1F242B]">{data.plan.loadNote}</p>
          {data.override.note && (
            <div className="rounded-2xl bg-[#FFF1D6] border border-[#E38B1F]/40 p-3.5 font-bold text-[#8A4B00]">
              ملحوظة ولي الأمر: {data.override.note}
            </div>
          )}
          <div className="space-y-2.5">
            {data.plan.tasks.map((t, i) => (
              <Link key={t.kind + i} href={t.href}
                className="tactile-card tactile-card-interactive rounded-3xl px-4 py-3.5 flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-[#B85C38] text-white flex items-center justify-center font-extrabold shrink-0">{i + 1}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-extrabold text-[#1F242B]">{t.title}</span>
                  <span className="block text-xs font-bold text-[#5C6370]">{t.reason}</span>
                </span>
                <span className="text-sm font-extrabold text-[#B85C38] shrink-0">{t.minutes} د</span>
                <ChevronLeft className="w-4 h-4 shrink-0 text-[#5C6370]" aria-hidden="true" />
              </Link>
            ))}
            {!data.plan.tasks.length && (
              <div className="text-center font-extrabold text-lg py-4">الجمعة إجازة 🌴 استمتع بيومك!</div>
            )}
          </div>
          <p className="text-xs font-bold text-[#5C6370]">
            الخطة بتتعدل لوحدها كل يوم حسب أدائك، وولي الأمر يقدر يشوفها ويغيّر وقتها أو مادة التركيز من لوحته.
          </p>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
