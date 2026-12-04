"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Lock } from "lucide-react";
import { useApp } from "../AppProvider";
import { isTimesTablesGrade } from "@/lib/grades";
import { TABLES } from "@/lib/times-content";

interface Report {
  masteredTables: number[];
  tables: Array<{ n: number; unlocked: boolean; mastered: boolean; stepsDone: number }>;
  speedBest: number;
  reviewDue: number;
  certificate: { earned: boolean };
  mostMissed: Array<{ a: number; b: number; attempts: number; wrong: number }>;
}

function ChildTimes({ childId, name, avatar }: { childId: string; name: string; avatar: string }) {
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    fetch(`/api/times-tables/report?childId=${encodeURIComponent(childId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setReport(d.eligible ? d.report : null))
      .catch(() => setReport(null));
  }, [childId]);

  if (!report) return <div className="h-24 rounded-2xl bg-[#F2EADB] animate-pulse" />;

  return (
    <div className="rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] p-4 space-y-3" data-testid={`times-report-${childId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-extrabold text-[#1F242B] flex items-center gap-2">
          <span className="text-xl">{avatar}</span>
          <span>{name}</span>
        </div>
        <div className="text-xs font-bold text-[#5C6370] flex flex-wrap gap-3">
          <span>أتقن {report.masteredTables.length} من {TABLES.length}</span>
          <span>أحسن نتيجة سرعة: {report.speedBest}</span>
          <span>مراجعة مستحقة: {report.reviewDue}</span>
          {report.certificate.earned && <span className="text-[#146B5E]">🏅 حافظ جدول الضرب</span>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" data-testid="times-report-tables">
        {report.tables.map((t) => (
          <span
            key={t.n}
            className={`min-w-[44px] px-2 py-1.5 rounded-xl border text-sm font-extrabold inline-flex items-center justify-center gap-1 ${
              t.mastered
                ? "bg-[#146B5E]/12 border-[#146B5E] text-[#146B5E]"
                : t.unlocked
                  ? "bg-[#FFFDF9] border-[#C44A20]/50 text-[#C44A20]"
                  : "bg-[#F2EADB]/60 border-[#E4D9C8] text-[#5C6370]/60"
            }`}
          >
            {t.mastered ? <CheckCircle2 className="w-3.5 h-3.5" /> : !t.unlocked ? <Lock className="w-3 h-3" /> : null}
            {t.n}
          </span>
        ))}
      </div>
      <div>
        <div className="text-xs font-bold text-[#5C6370] mb-1.5">أكتر العمليات اللي بيغلط فيها</div>
        {report.mostMissed.length === 0 ? (
          <div className="text-xs text-[#5C6370]">لسه مفيش أخطاء مسجلة.</div>
        ) : (
          <div dir="ltr" className="flex flex-wrap gap-1.5 justify-end" data-testid="times-report-missed">
            {report.mostMissed.map((m) => (
              <span key={`${m.a}-${m.b}`} className="px-2.5 py-1 rounded-xl bg-[#C93B3B]/10 text-[#C93B3B] text-sm font-extrabold tabular-nums">
                {m.a} × {m.b} = {m.a * m.b} <span className="text-[10px] opacity-80">({m.wrong}/{m.attempts})</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Parent report: one card per primary/preparatory child. */
export function TimesTablesReport() {
  const { childrenList } = useApp();
  const kids = childrenList.filter((c) => isTimesTablesGrade(c.grade_level));
  if (kids.length === 0) return null;
  return (
    <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="times-report">
      <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
        <span>✖️</span>
        <span>جدول الضرب</span>
      </h3>
      <div className="space-y-3">
        {kids.map((c) => (
          <ChildTimes key={c.id} childId={c.id} name={c.name} avatar={c.avatar} />
        ))}
      </div>
    </div>
  );
}
