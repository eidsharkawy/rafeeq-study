"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FlaskConical, ShieldAlert } from "lucide-react";
import type { ScienceLabSummary } from "@/lib/science-lab";

export function ScienceLabPanel({ folderId }: { folderId: string }) {
  const [lab, setLab] = useState<ScienceLabSummary | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/science-lab?folderId=${encodeURIComponent(folderId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        const list = Array.isArray(json?.labs) ? (json.labs as ScienceLabSummary[]) : [];
        setLab(list[0] || null);
      })
      .catch(() => {
        if (active) setLab(null);
      });
    return () => {
      active = false;
    };
  }, [folderId]);

  if (!lab) return null;

  const done = Boolean(lab.progress?.completed);

  return (
    <section
      className="mb-6 tactile-card rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-2 border-[#146B5E]/25"
      data-testid="science-lab-panel"
    >
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">
            <FlaskConical className="w-3.5 h-3.5" />
            <span>مختبر العلوم</span>
          </span>
          {done && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#146B5E] text-[#FFFDF9] text-[11px] font-extrabold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>تجربة مكتملة</span>
            </span>
          )}
          {lab.needs_adult && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#9A6B16]/15 text-[#9A6B16] text-[11px] font-extrabold">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>بإشراف بالغ</span>
            </span>
          )}
        </div>
        <h3 className="text-base sm:text-lg font-extrabold text-[#1F242B]">{lab.title}</h3>
        <p className="text-xs sm:text-sm text-[#5C6370] leading-relaxed">{lab.goal}</p>
      </div>

      <Link
        href={`/lab/${lab.id}`}
        className="tactile-btn tactile-btn-teal min-h-[48px] px-5 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 shrink-0"
      >
        <FlaskConical className="w-4 h-4" />
        <span>{done ? "مراجعة التجربة" : "ادخل المختبر"}</span>
        <ArrowLeft className="w-4 h-4" />
      </Link>
    </section>
  );
}
