"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, ChevronLeft, HandHeart, Target } from "lucide-react";
import { useApp } from "../AppProvider";
import { NewBadge } from "../NewBadge";
import { ChildAvatarBadge } from "../ChildAvatarBadge";
import { RafiqState } from "../RafiqState";
import { dayKey } from "@/lib/dates";
import {
  buildParentSummary,
  type ParentSummary,
  type SummaryDashboard,
  type SummaryInsight,
} from "@/lib/parent-summary";
import type { ParentTab } from "@/lib/parent-nav";

/**
 * «ملخص اليوم» — أول شاشة في لوحة ولي الأمر. بتجاوب ٣ أسئلة بس:
 * عمل إيه النهارده؟ ضعيف في إيه؟ محتاج مني إيه؟
 * التقارير والإعدادات في أقسامها المنفصلة بعدها.
 */
type SummaryResult =
  | { state: "ready"; summary: ParentSummary }
  | { state: "error" | "empty"; summary: null };

async function fetchSummary(childId: string): Promise<SummaryResult> {
  try {
    const [dashRes, insRes] = await Promise.all([
      fetch(`/api/reports/smart-dashboard?childId=${encodeURIComponent(childId)}`, { cache: "no-store" }),
      fetch("/api/parent/insights", { cache: "no-store" }),
    ]);
    if (!dashRes.ok) throw new Error("dashboard");
    const dash = (await dashRes.json()) as { dashboards: SummaryDashboard[] };
    const dashboard = dash.dashboards?.[0];
    if (!dashboard) return { state: "empty", summary: null };
    let insight: SummaryInsight | null = null;
    if (insRes.ok) {
      const ins = (await insRes.json()) as { children: SummaryInsight[] };
      insight = ins.children?.find((c) => c.id === childId) || null;
    }
    return { state: "ready", summary: buildParentSummary(dashboard, insight, dayKey()) };
  } catch {
    return { state: "error", summary: null };
  }
}

export function ParentSummaryTab({ onOpenTab }: { onOpenTab: (tab: ParentTab) => void }) {
  const router = useRouter();
  const { activeChild, selectChild } = useApp();
  const activeChildId = activeChild?.id;
  // The result is tagged with its child: another child derives back to
  // "loading" during render instead of an effect resetting the state.
  const [result, setResult] = useState<{ childId: string; value: SummaryResult } | null>(null);
  const current = result && activeChildId && result.childId === activeChildId ? result.value : null;
  const state: "loading" | "ready" | "error" | "empty" = !activeChildId
    ? "empty"
    : current
      ? current.state
      : "loading";
  const summary = current?.summary ?? null;

  const load = useCallback(async () => {
    if (!activeChildId) return;
    const value = await fetchSummary(activeChildId);
    setResult({ childId: activeChildId, value });
  }, [activeChildId]);

  useEffect(() => {
    if (!activeChildId) return;
    let alive = true;
    fetchSummary(activeChildId).then((value) => {
      if (alive) setResult({ childId: activeChildId, value });
    });
    return () => {
      alive = false;
    };
  }, [activeChildId]);

  if (state === "loading") {
    return <div className="h-56 rounded-3xl bg-[#F2EADB]/70 animate-pulse" data-testid="parent-summary-loading" />;
  }
  if (state === "error") {
    return <RafiqState kind="error" title="معرفناش نجهّز ملخص اليوم" action={{ label: "حاول تاني", onClick: load }} />;
  }
  if (state === "empty" || !summary || !activeChild) {
    return (
      <RafiqState
        kind="empty"
        title="لسه مفيش بيانات للملخص"
        body="أول ما ابنك يبدأ يذاكر، هتلاقي هنا ملخص يومه ونقاط ضعفه والحاجات اللي محتاجة منك."
        action={{ label: "إدارة الأطفال", onClick: () => onOpenTab("children") }}
      />
    );
  }

  const startHref = async (href: string) => {
    await selectChild(activeChild.id);
    router.push(href);
  };

  return (
    <div className="space-y-4" data-testid="parent-summary">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
          <ChildAvatarBadge avatar={activeChild.avatar} size="md" />
          <span>ملخص يوم {activeChild.name}</span>
        </h2>
        <NewBadge featureId="parent-summary" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* عمل إيه النهارده؟ */}
        <section className="ds-card p-5 space-y-3" data-testid="summary-today">
          <h3 className="ds-section-title flex items-center gap-2">
            <CalendarCheck className="h-5 w-5 text-[#146B5E]" aria-hidden="true" />
            عمل إيه النهارده؟
          </h3>
          <p className="ds-title">{summary.today.headline}</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="ds-stat">
              <span className="ds-stat-value">{summary.week.sessions}</span>
              <span className="ds-stat-label">جلسة الأسبوع</span>
            </div>
            <div className="ds-stat">
              <span className="ds-stat-value">{summary.week.minutes}</span>
              <span className="ds-stat-label">دقيقة مذاكرة</span>
            </div>
            <div className="ds-stat">
              <span className="ds-stat-value">{summary.week.accuracy ?? "—"}{summary.week.accuracy != null ? "٪" : ""}</span>
              <span className="ds-stat-label">دقة الإجابات</span>
            </div>
          </div>
          <button type="button" onClick={() => onOpenTab("weekly")} className="ds-btn ds-btn-secondary w-full cursor-pointer">
            تفاصيل تقرير الأسبوع
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>

        {/* ضعيف في إيه؟ */}
        <section className="ds-card p-5 space-y-3" data-testid="summary-weak">
          <h3 className="ds-section-title flex items-center gap-2">
            <Target className="h-5 w-5 text-[#C44A20]" aria-hidden="true" />
            ضعيف في إيه؟
          </h3>
          <p className="ds-title">{summary.weak.headline}</p>
          {summary.weak.subjects.length > 0 && (
            <ul className="space-y-1.5">
              {summary.weak.subjects.map((s) => (
                <li key={s.name} className="ds-body flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1F242B]">{s.name}</span>
                  <span className="ds-chip">دقة {s.accuracy}٪</span>
                </li>
              ))}
            </ul>
          )}
          {summary.weak.words.length > 0 && (
            <p className="ds-body ds-muted">
              أصعب كلمات: {summary.weak.words.map((w) => w.word).join("، ")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {summary.weak.dueToday > 0 && <span className="ds-chip">{summary.weak.dueToday} مراجعة مستحقة النهارده</span>}
            {summary.weak.mistakesOpen > 0 && <span className="ds-chip">{summary.weak.mistakesOpen} خطأ مفتوح</span>}
          </div>
          <button type="button" onClick={() => onOpenTab("report")} className="ds-btn ds-btn-secondary w-full cursor-pointer">
            تقرير التقدم بالتفصيل
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>

        {/* محتاج مني إيه؟ */}
        <section className="ds-card p-5 space-y-3" data-testid="summary-actions">
          <h3 className="ds-section-title flex items-center gap-2">
            <HandHeart className="h-5 w-5 text-[#2457A7]" aria-hidden="true" />
            محتاج مني إيه؟
          </h3>
          <ul className="space-y-3">
            {summary.actions.map((a) => (
              <li key={a.id} className={a.urgent ? "rounded-2xl border border-[#C44A20]/35 bg-[#C44A20]/5 p-3" : ""}>
                <p className="ds-body font-extrabold text-[#1F242B]">{a.label}</p>
                <p className="ds-body ds-muted mt-0.5">{a.detail}</p>
                {a.tab ? (
                  <button
                    type="button"
                    onClick={() => onOpenTab(a.tab as ParentTab)}
                    className="ds-btn ds-btn-primary mt-2 cursor-pointer"
                  >
                    افتح القسم
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : a.href ? (
                  <button type="button" onClick={() => startHref(a.href!)} className="ds-btn ds-btn-primary mt-2 cursor-pointer">
                    ابدأ دلوقتي
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="ds-body ds-muted">
        عايز حاجة معينة؟{" "}
        <Link href="/discover" className="font-extrabold text-[#2457A7] hover:underline">
          ابحث عن أي ميزة بالاسم من «اكتشف»
        </Link>
        .
      </p>
    </div>
  );
}
