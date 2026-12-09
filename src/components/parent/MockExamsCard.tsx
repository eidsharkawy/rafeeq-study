"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, FileText } from "lucide-react";
import { mockExamGrade } from "@/lib/mock-exam-core";
import type { ParentMockExamChild } from "@/lib/learning";

function scoreColor(pct: number): string {
  return pct >= 85 ? "#146B5E" : pct >= 60 ? "#9A6B16" : "#C93B3B";
}

/** Recent timed mock exams per child (date, subject, score) for the parent. */
export function MockExamsCard() {
  const [children, setChildren] = useState<ParentMockExamChild[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/parent/mock-exams", { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || "تعذر تحميل الامتحانات التجريبية");
        setChildren((json.children || []) as ParentMockExamChild[]);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "تعذر تحميل الامتحانات التجريبية"));
  }, []);

  if (error) {
    return (
      <div role="alert" className="rounded-2xl bg-[#F8E9E8] border border-[#B42318]/30 p-4 font-bold text-[#B42318]">
        {error}
      </div>
    );
  }
  if (!children) return <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" />;

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="parent-mock-exams">
      <h2 className="text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
        <ClipboardList className="w-6 h-6 text-[#7A4FB5]" />
        امتحانات المحاكاة الأخيرة
      </h2>
      {children.length === 0 ? (
        <p className="text-sm font-bold text-[#5C6370]">لسه مفيش أطفال مضافين.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {children.map(({ child, exams }) => (
            <div key={child.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-2.5">
              <h3 className="font-extrabold text-[#1F242B]">
                {child.avatar} {child.name}
                {child.gradeLevel ? <span className="text-sm font-bold text-[#5C6370]"> — {child.gradeLevel}</span> : null}
              </h3>
              {exams.length === 0 ? (
                <p className="text-sm text-[#5C6370]">لسه ما عملش امتحان محاكاة. يقدر يبدأ من «امتحان تجريبي» في صفحته.</p>
              ) : (
                <ul className="space-y-1.5">
                  {exams.map((e) => (
                    <li
                      key={e.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] px-3 py-2 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="block font-extrabold text-[#1F242B] truncate">{e.subject_name || e.title}</span>
                        <span className="block text-[11px] font-bold text-[#5C6370]">
                          {new Date(e.finished_at || e.started_at).toLocaleDateString("ar-EG", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                          {e.title && e.subject_name && e.title !== e.subject_name ? ` • ${e.title}` : ""}
                        </span>
                      </span>
                      {e.status === "done" ? (
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="font-extrabold" style={{ color: scoreColor(e.pct) }}>
                            {e.score}/{e.total} ({e.pct}%) • {mockExamGrade(e.pct).label}
                          </span>
                          <Link
                            href={`/exam/${e.id}?childId=${encodeURIComponent(child.id)}`}
                            className="inline-flex items-center gap-1 rounded-full bg-[#7A4FB5]/10 text-[#7A4FB5] px-2.5 py-1 text-[11px] font-extrabold"
                          >
                            <FileText className="w-3.5 h-3.5" /> ورقة الإجابة
                          </Link>
                        </span>
                      ) : (
                        <span className="font-extrabold text-[#2457A7] shrink-0">لسه ما خلصش</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
