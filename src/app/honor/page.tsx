"use client";
import React, { useEffect, useState } from "react";
import { Printer, Award } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";

interface Board {
  weekFrom: string; weekTo: string;
  children: Array<{
    child: { id: string; name: string; avatar: string; grade_level: string };
    answered: number; accuracy: number; activeDays: number; badges: number; streak: number; level: number;
    highlights: string[];
  }>;
}
function Inner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<Board | null>(null);
  useEffect(() => {
    fetch("/api/learn/honor", { cache: "no-store" }).then((r) => r.json()).then(setData).catch(() => {});
  }, [activeChild?.id]);
  if (!data) return <div className="max-w-3xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  return (
    <div className="max-w-3xl mx-auto space-y-5 print:space-y-3">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <Award className="w-10 h-10 text-[#E6A817] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">لوحة شرف العيلة</h1>
        <p className="text-sm font-bold text-[#5C6370]">إنجازات الأسبوع من {data.weekFrom} لـ {data.weekTo} — كل بطل له لحظته، من غير مقارنة</p>
        <button type="button" onClick={() => window.print()}
          className="print:hidden tactile-btn px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 bg-[#2457A7] text-white min-h-[44px]">
          <Printer className="w-4 h-4" /> اطبع / شارك PDF
        </button>
      </section>
      <div className="grid sm:grid-cols-2 gap-4">
        {data.children.map((c) => (
          <section key={c.child.id} className="tactile-card rounded-3xl p-6 text-center space-y-3">
            <ChildAvatarBadge avatar={c.child.avatar} size="xl" label={c.child.name} className="mx-auto" />
            <div className="font-extrabold text-2xl">{c.child.name}</div>
            <div className="text-xs font-bold text-[#5C6370]">{c.child.grade_level} • المستوى {c.level}</div>
            <ul className="space-y-2 text-right">
              {c.highlights.map((h, i) => <li key={i} className="rounded-2xl bg-[#F2EADB]/70 p-3 font-bold">{h}</li>)}
            </ul>
            <div className="grid grid-cols-3 gap-2 text-center font-extrabold">
              <div className="rounded-2xl bg-[#146B5E]/10 p-2">{c.answered}<div className="text-[11px] text-[#5C6370]">سؤال</div></div>
              <div className="rounded-2xl bg-[#2457A7]/10 p-2">{c.accuracy}%<div className="text-[11px] text-[#5C6370]">دقة</div></div>
              <div className="rounded-2xl bg-[#E6A817]/15 p-2">{c.badges}<div className="text-[11px] text-[#5C6370]">شارة</div></div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
