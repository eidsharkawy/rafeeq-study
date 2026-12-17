"use client";
import React, { useEffect, useState } from "react";
import { Trophy, CheckCircle2, Circle, Medal, Star, Target, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";

interface Season {
  name: string; seasonKey: string; isFriday: boolean; points: number; badgeEarned: boolean;
  missions: Array<{ id: string; label: string; target: number; value: number; done: boolean }>;
  standings: Array<{ child: { id: string; name: string; avatar: string }; points: number; answered: number; activeDays: number; isMe: boolean }>;
}
function Inner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<Season | null>(null);
  useEffect(() => {
    fetch("/api/learn/season", { cache: "no-store" }).then((r) => r.json()).then(setData).catch(() => {});
  }, [activeChild?.id]);
  if (!data) return <div className="max-w-2xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <Trophy className="w-10 h-10 text-[#E6A817] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">{data.name}</h1>
        <p className="text-sm font-bold text-[#5C6370]">بطولة شهر {data.seasonKey} — نقاط الشهر بتتحسب على هدفك اليومي حسب عمرك، فالمنافسة عادلة، ودي غير «نتيجة الأسبوع من ١٠٠». الجمعة إجازة ومش بتتحسب 🌴</p>
        {data.isFriday && <div className="font-extrabold text-[#146B5E]">النهارده الجمعة — إجازة! ارجع بكره 💚</div>}
        <div className="text-3xl font-extrabold text-[#9A6B16]">{data.points} نقطة بطولة الشهر</div>
        {data.badgeEarned && <div className="font-extrabold text-[#146B5E]">شارة الموسم في جيبك 🏅</div>}
      </section>
      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h2 className="font-extrabold text-lg flex items-center gap-2"><Target className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> مهام الموسم</h2>
        {data.missions.map((m) => (
          <div key={m.id} className="space-y-1">
            <div className="flex justify-between font-bold text-sm">
              <span className="inline-flex items-center gap-1.5 min-w-0">{m.done ? <CheckCircle2 className="w-4 h-4 text-[#146B5E] shrink-0" aria-hidden="true" /> : <Circle className="w-4 h-4 text-[#5C6370] shrink-0" aria-hidden="true" />} {m.label}</span><span>{Math.min(m.value, m.target)}/{m.target}</span>
            </div>
            <div className="h-3 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
              <div className="h-full bg-[#E6A817] rounded-full" style={{ width: `${Math.min(100, (m.value / m.target) * 100)}%` }} />
            </div>
          </div>
        ))}
        <p className="text-xs font-bold text-[#5C6370]">خلّص المهام الأربعة وتاخد شارة الموسم 🏅</p>
      </section>
      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h2 className="font-extrabold text-lg flex items-center gap-2"><Users className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> ترتيب العيلة (عادل حسب العمر)</h2>
        {data.standings.map((s, i) => (
          <div key={s.child.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl p-3 font-extrabold ${s.isMe ? "bg-[#E6A817]/15 ring-2 ring-[#E6A817]/50" : "bg-[#F2EADB]/60"}`}>
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${i === 0 ? "bg-[#E6A817]/20 text-[#9A6B16]" : i === 1 ? "bg-[#5C6370]/12 text-[#5C6370]" : "bg-[#C44A20]/12 text-[#C44A20]"}`}>{i < 2 ? <Medal className="w-5 h-5" aria-hidden="true" /> : <Star className="w-5 h-5" aria-hidden="true" />}</span>
            <span className="text-2xl">{s.child.avatar}</span>
            <span className="flex-1 min-w-[90px]">{s.child.name}{s.isMe ? " (إنت)" : ""}</span>
            <span className="text-sm text-[#5C6370]">{s.answered} سؤال الشهر ده • {s.activeDays} يوم نشاط</span>
            <span className="shrink-0">{s.points} نقطة شهر</span>
          </div>
        ))}
      </section>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
