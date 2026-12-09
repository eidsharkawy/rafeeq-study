"use client";
import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, CalendarDays, Pin, School, Sun, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ScheduleEditor } from "@/components/ScheduleEditor";
import { WEEKDAYS_AR, type ScheduleBlock } from "@/lib/next-ten-core";

interface ScheduleData {
  weekday: number;
  isFriday: boolean;
  today: ScheduleBlock[];
  windows: Array<{ start: string; end: string }>;
  all: ScheduleBlock[];
}

/**
 * «جدولي» — the student builds their own school/tutor schedule here
 * (add / edit / delete). The parent sees and can edit the same rows
 * from their dashboard; edits from either side appear for the other.
 */
function Inner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<ScheduleData | null>(null);
  const load = useCallback(() => {
    fetch("/api/learn/schedule", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);
  useEffect(load, [load, activeChild?.id]);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <CalendarClock className="w-10 h-10 text-[#2457A7] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">جدولي</h1>
        <p className="text-sm font-bold text-[#5C6370]">
          اعمل جدول مدرستك ودروسك بنفسك يا بطل — ضيف وعدّل وامسح براحتك،
          ورفيق هيقترح أنسب وقت للمذاكرة حوالين مواعيدك. ولي الأمر يقدر يشوفه ويعدّله من لوحته كمان.
        </p>
      </section>

      {data && (
        <section className="tactile-card rounded-3xl p-5 space-y-2" data-testid="schedule-today">
          <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><Sun className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> يومك النهارده ({WEEKDAYS_AR[data.weekday]})</h2>
          {data.isFriday ? (
            <div className="font-bold text-[#146B5E]">الجمعة إجازة 🌴 مفيش مذاكرة النهارده</div>
          ) : (
            <>
              {data.today.length === 0 && (
                <div className="text-sm font-bold text-[#5C6370]">مفيش مواعيد النهارده — يومك فاضي للمذاكرة واللعب 🎈</div>
              )}
              {data.today.map((b) => (
                <div key={b.id} className="flex justify-between rounded-2xl bg-[#2457A7]/8 px-3 py-2 font-bold text-sm">
                  <span className="inline-flex items-center gap-1.5">{b.kind === "school" ? <School className="w-4 h-4 text-[#2457A7] shrink-0" aria-hidden="true" /> : b.kind === "tutor" ? <Users className="w-4 h-4 text-[#146B5E] shrink-0" aria-hidden="true" /> : <Pin className="w-4 h-4 text-[#C44A20] shrink-0" aria-hidden="true" />} {b.title}</span>
                  <span dir="ltr">{b.start}–{b.end}</span>
                </div>
              ))}
              {data.windows.length > 0 && (
                <div className="text-sm font-bold text-[#146B5E]">
                  أنسب وقت مذاكرة حواليك: {data.windows.map((w) => `${w.start}–${w.end}`).join(" أو ")} ⭐
                </div>
              )}
            </>
          )}
        </section>
      )}

      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><CalendarDays className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> مواعيد الأسبوع</h2>
        {data ? (
          <ScheduleEditor
            mode="child"
            blocks={data.all}
            onChanged={() => load()}
          />
        ) : (
          <div className="h-32 rounded-3xl bg-[#F2EADB] animate-pulse" />
        )}
      </section>
    </div>
  );
}
export default function Page() {
  return (
    <AppShell>
      <Inner />
    </AppShell>
  );
}
