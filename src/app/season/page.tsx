"use client";
import React, { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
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
        <p className="text-sm font-bold text-[#5C6370]">بطولة شهر {data.seasonKey} — النقاط بتتحسب على هدفك اليومي حسب عمرك، فالمنافسة عادلة. الجمعة إجازة ومش بتتحسب 🌴</p>
        {data.isFriday && <div className="font-extrabold text-[#146B5E]">النهارده الجمعة — إجازة! ارجع بكره 💚</div>}
        <div className="text-3xl font-extrabold text-[#9A6B16]">{data.points} نقطة</div>
        {data.badgeEarned && <div className="font-extrabold text-[#146B5E]">شارة الموسم في جيبك 🏅</div>}
      </section>
      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h2 className="font-extrabold text-lg">مهام الموسم 🎯</h2>
        {data.missions.map((m) => (
          <div key={m.id} className="space-y-1">
            <div className="flex justify-between font-bold text-sm">
              <span>{m.done ? "✅" : "⬜"} {m.label}</span><span>{Math.min(m.value, m.target)}/{m.target}</span>
            </div>
            <div className="h-3 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
              <div className="h-full bg-[#E6A817] rounded-full" style={{ width: `${Math.min(100, (m.value / m.target) * 100)}%` }} />
            </div>
          </div>
        ))}
        <p className="text-xs font-bold text-[#5C6370]">خلّص المهام الأربعة وتاخد شارة الموسم 🏅</p>
      </section>
      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h2 className="font-extrabold text-lg">ترتيب العيلة (عادل حسب العمر)</h2>
        {data.standings.map((s, i) => (
          <div key={s.child.id} className={`flex items-center gap-3 rounded-2xl p-3 font-extrabold ${s.isMe ? "bg-[#E6A817]/15 ring-2 ring-[#E6A817]/50" : "bg-[#F2EADB]/60"}`}>
            <span className="text-xl">{i === 0 ? "🥇" : i === 1 ? "🥈" : "⭐"}</span>
            <span className="text-2xl">{s.child.avatar}</span>
            <span className="flex-1">{s.child.name}{s.isMe ? " (إنت)" : ""}</span>
            <span className="text-sm text-[#5C6370]">{s.answered} سؤال • {s.activeDays} يوم</span>
            <span>{s.points} نقطة</span>
          </div>
        ))}
      </section>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
