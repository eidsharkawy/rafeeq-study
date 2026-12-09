"use client";

import React, { useState } from "react";
import Link from "next/link";
import { FileText, Printer } from "lucide-react";
import { useApp } from "@/components/AppProvider";

/**
 * تقرير أسبوعي صفحة واحدة للطباعة/PDF (idea 8) — بطاقة دخول للوحة ولي
 * الأمر: تقرير الطفل المحدد أو كل الأولاد (صفحة لكل طفل)، الأسبوع
 * الحالي أو اللي فات. الحفظ PDF بيتم من نافذة طباعة المتصفح.
 * نقطة التكامل: لوحة ولي الأمر جنب WeeklyParentReport.
 */
export function WeeklyReportPrintCard() {
  const { activeChild } = useApp();
  const [week, setWeek] = useState<"current" | "last">("current");
  const href = (childId: string) =>
    `/parent/weekly-report-print?childId=${encodeURIComponent(childId)}&week=${week}`;

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3" data-testid="weekly-report-print-card">
      <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
        <FileText className="w-5 h-5 text-[#2457A7]" /> تقرير أسبوعي — صفحة واحدة
      </h2>
      <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
        تقدم الطفل وأضعف مواده وأهم أخطائه في صفحة A4 واحدة جاهزة للطباعة أو الحفظ PDF من نافذة
        طباعة المتصفح، أو نسخ ملخص نصي للإرسال.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-2xl bg-[#F2EADB] p-1" role="group" aria-label="الأسبوع">
          {(
            [
              ["current", "الأسبوع الحالي"],
              ["last", "الأسبوع اللي فات"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setWeek(value)}
              aria-pressed={week === value}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                week === value ? "bg-[#FFFDF9] text-[#1F242B] shadow-sm" : "text-[#5C6370]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {activeChild?.id && (
          <Link
            href={href(activeChild.id)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#2457A7] text-white text-sm font-extrabold px-4 py-2.5"
          >
            <Printer className="w-4 h-4" /> تقرير {activeChild.name}
          </Link>
        )}
        <Link
          href={href("all")}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F2EADB] text-[#1F242B] text-sm font-extrabold px-4 py-2.5"
        >
          <Printer className="w-4 h-4" /> كل الأولاد (صفحة لكل طفل)
        </Link>
      </div>
    </section>
  );
}
