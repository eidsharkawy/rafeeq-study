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
  focus: number;
  certificate: { earned: boolean };
  mostMissed: Array<{ a: number; b: number; attempts: number; wrong: number }>;
}

async function parentTimesPost(childId: string, body: Record<string, unknown>) {
  const res = await fetch("/api/times-tables/report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ childId, ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; report?: Report; summary?: unknown };
  if (!res.ok) throw new Error(data.error || "تعذر تنفيذ الطلب");
  return data;
}

function ChildTimes({ childId, name, avatar }: { childId: string; name: string; avatar: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [resetScope, setResetScope] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch(`/api/times-tables/report?childId=${encodeURIComponent(childId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setReport(d.eligible ? d.report : null))
      .catch(() => setReport(null));
  }, [childId]);

  if (!report) return <div className="h-24 rounded-2xl bg-[#F2EADB] animate-pulse" />;

  const changeFocus = async (table: number) => {
    setMsg("");
    setBusy(true);
    try {
      const d = await parentTimesPost(childId, { action: "focus", table });
      if (d.report) setReport(d.report);
      setMsg(table === 0 ? "اتحفظ: التدريب على كل الجداول ✅" : `اتحفظ: التدريب على جدول ${table} ✅`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "تعذر الحفظ");
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    setBusy(true);
    try {
      const d = await parentTimesPost(childId, { action: "reset", scope: resetScope, confirm: true });
      if (d.report) setReport(d.report);
      setConfirming(false);
      setMsg(
        resetScope === 0
          ? "اتمسح تقدم كل الجداول، والطفل هيبدأ من جدول ٢ من الأول."
          : `اتمسح تقدم جدول ${resetScope}، والطفل هيعيده من الأول.`
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "تعذر إعادة الضبط");
    } finally {
      setBusy(false);
    }
  };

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
      <div className="rounded-2xl border border-[#E4D9C8] bg-[#F2EADB]/40 p-3 space-y-3" data-testid="times-parent-controls">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`times-focus-${childId}`} className="text-xs font-extrabold text-[#1F242B]">
            نطاق التدريب:
          </label>
          <select
            id={`times-focus-${childId}`}
            data-testid="times-focus-select"
            value={report.focus}
            disabled={busy}
            onChange={(e) => void changeFocus(Number(e.target.value))}
            className="min-h-[40px] px-2.5 rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] text-sm font-bold text-[#1F242B] cursor-pointer"
          >
            <option value={0}>كل الجداول</option>
            {TABLES.map((n) => (
              <option key={n} value={n}>
                جدول {n} بس
              </option>
            ))}
          </select>
          <span className="text-[11px] font-bold text-[#5C6370]">
            {report.focus === 0
              ? "التدريب والمراجعة وتحدي السرعة من كل الجداول"
              : `الطفل هيركّز على جدول ${report.focus} في التدريب والمراجعة وتحدي السرعة`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`times-reset-${childId}`} className="text-xs font-extrabold text-[#1F242B]">
            إعادة ضبط التقدم:
          </label>
          <select
            id={`times-reset-${childId}`}
            data-testid="times-reset-scope"
            value={resetScope}
            disabled={busy || confirming}
            onChange={(e) => setResetScope(Number(e.target.value))}
            className="min-h-[40px] px-2.5 rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] text-sm font-bold text-[#1F242B] cursor-pointer"
          >
            <option value={0}>كل الجداول</option>
            {TABLES.map((n) => (
              <option key={n} value={n}>
                جدول {n} بس
              </option>
            ))}
          </select>
          {!confirming ? (
            <button
              type="button"
              data-testid="times-reset-btn"
              disabled={busy}
              onClick={() => {
                setMsg("");
                setConfirming(true);
              }}
              className="min-h-[40px] px-4 rounded-2xl text-sm font-extrabold cursor-pointer bg-[#C93B3B]/10 border border-[#C93B3B]/40 text-[#C93B3B] disabled:opacity-50"
            >
              إعادة ضبط التقدم
            </button>
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#C93B3B]">
                {resetScope === 0
                  ? "هيمسح تقدم كل الجداول ونتائج السرعة، والاختبار الشامل والشهادة لو موجودين. مفيش تراجع!"
                  : `هيمسح تقدم جدول ${resetScope}، والاختبار الشامل والشهادة لو موجودين. مفيش تراجع!`}
              </span>
              <button
                type="button"
                data-testid="times-reset-confirm"
                disabled={busy}
                onClick={() => void doReset()}
                className="min-h-[40px] px-4 rounded-2xl text-sm font-extrabold cursor-pointer bg-[#C93B3B] text-white disabled:opacity-50"
              >
                أيوه، امسح التقدم
              </button>
              <button
                type="button"
                data-testid="times-reset-cancel"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="min-h-[40px] px-4 rounded-2xl text-sm font-extrabold cursor-pointer border border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B] disabled:opacity-50"
              >
                إلغاء
              </button>
            </span>
          )}
        </div>
        {msg && (
          <div className="text-xs font-bold text-[#5C6370]" data-testid="times-parent-msg">
            {msg}
          </div>
        )}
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
