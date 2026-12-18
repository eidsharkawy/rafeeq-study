"use client";

import React, { useEffect, useState } from "react";
import { DateField } from "@/components/DateField";
import { Palmtree } from "lucide-react";
import { AR_WEEKDAYS, MIDYEAR_PICKABLE_DAYS, weekdayOf } from "@/lib/midyear-break-core";

interface ChildPlan {
  child: { id: string; name: string; avatar: string; color: string; grade_level: string };
  settings: { enabled: boolean; days: number[]; startDate: string; endDate: string | null; persisted: boolean };
  state: "disabled" | "upcoming" | "ended" | "friday" | "rest" | "scheduled";
  next_day: string | null;
  today_status: "done" | "pending" | null;
  progress: { doneDays: number; skippedDays: number; scheduledSoFar: number; lastDoneDay: string | null };
}

interface ParentMidyear {
  today: string;
  children: ChildPlan[];
}

function dayLabel(day: string | null): string {
  if (!day) return "—";
  const [, m, d] = day.split("-").map(Number);
  return `${AR_WEEKDAYS[weekdayOf(day)]} ${d}/${m}`;
}

const STATE_LABEL: Record<ChildPlan["state"], string> = {
  disabled: "متوقفة",
  upcoming: "لسه هتبدأ بعد الامتحانات (٨ يناير)",
  ended: "خلصت",
  friday: "النهارده الجمعة إجازة",
  rest: "النهارده راحة",
  scheduled: "النهارده يوم مجموعة",
};

/**
 * خطة إجازة نصف السنة عند ولي الأمر: تشغيل/إيقاف لكل طفل، اختيار ٣ أيام
 * (الجمعة إجازة دايمًا ومش قابلة للاختيار)، تاريخ نهاية اختياري، ومتابعة
 * هادية من غير أي عقاب على اليوم اللي يفوت.
 */
export function MidyearBreakParentCard() {
  const [data, setData] = useState<ParentMidyear | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyChild, setBusyChild] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/parent/midyear-break", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setData(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  if (failed) return null;
  if (!data) return <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" data-testid="midyear-break-parent-loading" />;
  if (data.children.length === 0) return null;

  async function update(childId: string, patch: Record<string, unknown>) {
    setBusyChild(childId);
    setError(null);
    try {
      const r = await fetch("/api/parent/midyear-break", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId, ...patch }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) {
        setError(j?.error || "ما اتحفظتش، جرّب تاني");
        return;
      }
      setData({ today: j.today, children: j.children });
    } catch {
      setError("ما اتحفظتش، جرّب تاني");
    } finally {
      setBusyChild(null);
    }
  }

  function toggleDay(plan: ChildPlan, day: number) {
    const current = plan.settings.days;
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    if (next.length !== 3) {
      setError("الخطة ٣ أيام بالظبط — شيل يوم الأول وبعدين اختار غيره");
      return;
    }
    void update(plan.child.id, { days: next });
  }

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="midyear-break-parent">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Palmtree className="w-5 h-5 text-[#146B5E]" /> خطة إجازة نصف السنة
        </h2>
        <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          من ٨ يناير ٢٠٢٧ • ٣ أيام في الأسبوع • الجمعة إجازة دايمًا
        </span>
      </div>
      <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
        مراجعة خفيفة بعد الامتحانات: مجموعة قصيرة (حوالي ٦ أسئلة) من نقاط الضعف والمستحق للمراجعة،
        من غير ضغط — اليوم اللي يفوت بيعدي عادي، مفيش تعويض ولا خصم ولا سلسلة بتضيع.
      </p>
      {error && (
        <p className="text-sm font-extrabold text-[#B3261E]" role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {data.children.map((plan) => (
          <div key={plan.child.id} className="p-3.5 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] space-y-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0"
                style={{ background: `${plan.child.color}22` }}
              >
                {plan.child.avatar}
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-extrabold text-[#1F242B] truncate">{plan.child.name}</div>
                <div className="text-[11px] font-bold text-[#5C6370]">
                  {STATE_LABEL[plan.state]}
                  {plan.state === "scheduled" && plan.today_status
                    ? plan.today_status === "done"
                      ? " • خلصها ✓"
                      : " • لسه ما اتعملتش"
                    : ""}
                  {plan.settings.enabled && plan.next_day ? ` • الجاية ${dayLabel(plan.next_day)}` : ""}
                </div>
              </div>
              <button
                type="button"
                disabled={busyChild === plan.child.id}
                onClick={() => void update(plan.child.id, { enabled: !plan.settings.enabled })}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0 cursor-pointer disabled:opacity-60 ${
                  plan.settings.enabled
                    ? "bg-[#146B5E] text-[#FFFDF9]"
                    : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#5C6370]"
                }`}
                aria-pressed={plan.settings.enabled}
              >
                {plan.settings.enabled ? "شغالة" : "متوقفة"}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5" aria-label={`أيام خطة ${plan.child.name}`}>
              {MIDYEAR_PICKABLE_DAYS.map((day) => {
                const selected = plan.settings.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={busyChild === plan.child.id || !plan.settings.enabled}
                    onClick={() => toggleDay(plan, day)}
                    aria-pressed={selected}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50 ${
                      selected
                        ? "bg-[#2457A7] text-white"
                        : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#5C6370]"
                    }`}
                  >
                    {AR_WEEKDAYS[day]}
                  </button>
                );
              })}
              <span className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-[#F2EADB] text-[#8B8172]">
                الجمعة إجازة دايمًا
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#5C6370]">
              <label className="flex flex-wrap items-center gap-1.5 max-w-full">
                نهاية الخطة (اختياري)
                <DateField
                  value={plan.settings.endDate || ""}
                  onChange={(v) => void update(plan.child.id, { endDate: v || null })}
                  yearFrom={Number(plan.settings.startDate.slice(0, 4)) || 2026}
                  yearTo={(Number(plan.settings.startDate.slice(0, 4)) || 2026) + 2}
                  selectClassName="px-2 py-1 rounded-lg border border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B] font-bold min-h-[40px] cursor-pointer"
                />
              </label>
              {plan.settings.endDate && (
                <button
                  type="button"
                  disabled={busyChild === plan.child.id}
                  onClick={() => void update(plan.child.id, { endDate: null })}
                  className="font-extrabold text-[#2457A7] cursor-pointer disabled:opacity-60"
                >
                  من غير نهاية
                </button>
              )}
            </div>

            <p className="text-xs font-bold text-[#5C6370]">
              أيام اتعملت: {plan.progress.doneDays}
              {plan.progress.scheduledSoFar > 0
                ? ` • أيام عدت من غير مجموعة: ${plan.progress.skippedDays} (عادي، من غير تعويض)`
                : ""}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
