"use client";
import React, { useEffect, useState } from "react";
import { Award, CalendarCheck, CheckCircle2, Flame, Printer, Sparkles, Target, TrendingUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";
import { honorHighlightKind, type HonorHighlightKind } from "@/lib/next-ten-core";

const HIGHLIGHT_META: Record<HonorHighlightKind, { Icon: typeof Award; cls: string }> = {
  answered: { Icon: CheckCircle2, cls: "bg-[#146B5E]/12 text-[#146B5E]" },
  accuracy: { Icon: Target, cls: "bg-[#C44A20]/12 text-[#C44A20]" },
  growth: { Icon: TrendingUp, cls: "bg-[#146B5E]/12 text-[#146B5E]" },
  days: { Icon: CalendarCheck, cls: "bg-[#2457A7]/12 text-[#2457A7]" },
  badges: { Icon: Award, cls: "bg-[#E6A817]/18 text-[#9A6B16]" },
  streak: { Icon: Flame, cls: "bg-[#C44A20]/12 text-[#C44A20]" },
  fresh: { Icon: Sparkles, cls: "bg-[#E6A817]/18 text-[#9A6B16]" },
};

interface Board {
  weekFrom: string; weekTo: string;
  children: Array<{
    child: { id: string; name: string; avatar: string; grade_level: string };
    rank: number; isLeader: boolean; weekScore: number;
    answered: number; accuracy: number; activeDays: number; badges: number; streak: number; level: number;
    highlights: string[];
  }>;
}

const RANK_LABELS = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
function rankLabel(rank: number): string { return RANK_LABELS[rank - 1] || `رقم ${rank}`; }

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
        <p className="text-sm font-bold text-[#5C6370]">إنجازات الأسبوع من {data.weekFrom} لـ {data.weekTo} — مترتبين بنتيجة الأسبوع من ١٠٠، بطل الأسبوع الأول</p>
        <button type="button" onClick={() => window.print()}
          className="print:hidden tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 min-h-[44px] cursor-pointer">
          <Printer className="w-4 h-4" aria-hidden="true" /> اطبع / شارك PDF
        </button>
      </section>
      <div className="grid sm:grid-cols-2 gap-4">
        {data.children.map((c) => (
          <section key={c.child.id} className="tactile-card rounded-3xl p-6 text-center space-y-3">
            <div className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-extrabold ${c.rank === 1 ? "bg-[#E6A817] text-[#3D2C00]" : "bg-[#2457A7]/12 text-[#2457A7]"}`}>
              <Award className="w-4 h-4" aria-hidden="true" />
              المركز {rankLabel(c.rank)}{c.rank === 1 ? " — بطل الأسبوع" : ""}
            </div>
            <ChildAvatarBadge avatar={c.child.avatar} size="xl" label={c.child.name} className="mx-auto" />
            <div className="font-extrabold text-2xl">{c.child.name}</div>
            <div className="text-lg font-extrabold text-[#146B5E]">نتيجة الأسبوع {c.weekScore} من ١٠٠</div>
            <div className="text-xs font-bold text-[#5C6370]">{c.child.grade_level} • المستوى {c.level}</div>
            <ul className="space-y-2 text-right">
              {c.highlights.map((h, i) => {
                const { Icon, cls } = HIGHLIGHT_META[honorHighlightKind(h)];
                return (
                  <li key={i} className="rounded-2xl bg-[#F2EADB]/70 p-3 font-bold flex items-center gap-2.5">
                    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${cls}`}>
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-sm sm:text-base">{h}</span>
                  </li>
                );
              })}
            </ul>
            <div className="grid grid-cols-3 gap-2 text-center font-extrabold">
              <div className="rounded-2xl bg-[#146B5E]/10 p-2">{c.answered}<div className="text-[11px] text-[#5C6370]">سؤال الأسبوع ده</div></div>
              <div className="rounded-2xl bg-[#2457A7]/10 p-2">{c.accuracy}%<div className="text-[11px] text-[#5C6370]">دقة الأسبوع ده</div></div>
              <div className="rounded-2xl bg-[#E6A817]/15 p-2">{c.badges}<div className="text-[11px] text-[#5C6370]">شارة الأسبوع ده</div></div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
