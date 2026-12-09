"use client";

import React, { useState } from "react";
import { CheckCircle2, MinusCircle, Printer, XCircle, ClipboardList } from "lucide-react";
import { buildAnswerSheet, type AnswerSheetReviewItem } from "@/lib/mock-exam-core";
import { MistakeExplanation } from "./learn/MistakeExplanation";

export interface AnswerSheetHeader {
  title: string;
  childName?: string;
  gradeLevel?: string;
  finishedAt?: string | null;
  durationLabel?: string;
}

/**
 * ورقة إجابة الامتحان المحاكي: قابلة للعرض والطباعة (اطبع / احفظ PDF).
 * كل سؤال بدرجته (١/١ أو ٠/١)، إجابة الطفل، الإجابة الصح، والشرح،
 * وفي الآخر الدرجة النهائية من المجموع والتقدير.
 * الطباعة بتستخدم كلاسات globals الموجودة: .worksheet و .no-print —
 * اللي بره الورقة (أزرار/كروت النتيجة) يتعلم no-print في الصفحة.
 */
export function MockExamAnswerSheet({
  header,
  review,
  showMistakeExplanation = true,
}: {
  header: AnswerSheetHeader;
  review: AnswerSheetReviewItem[];
  /** الشرح التفاعلي للغلطات على الشاشة؛ في الطباعة بيظهر الشرح المكتوب. */
  showMistakeExplanation?: boolean;
}) {
  const [withExplanations, setWithExplanations] = useState(true);
  const sheet = buildAnswerSheet(review);
  const { grade } = sheet;
  const finished = header.finishedAt
    ? new Date(header.finishedAt).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : "";

  return (
    <section className="space-y-3" data-testid="exam-answer-sheet">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-extrabold text-[#1F242B] text-lg flex items-center gap-2"><ClipboardList className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ورقة الإجابة</h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-bold text-[#1F242B] cursor-pointer">
            <input type="checkbox" checked={withExplanations} onChange={(e) => setWithExplanations(e.target.checked)} />
            إظهار الشرح
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={sheet.total === 0}
            data-testid="print-answer-sheet"
            className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> اطبع ورقة الإجابة / PDF
          </button>
        </div>
      </div>

      <div className="worksheet bg-[#FFFDF9] rounded-3xl border border-[#E4D9C8] p-5 sm:p-7 space-y-5">
        {/* ترويسة الورقة */}
        <div className="flex flex-wrap justify-between items-end gap-4 border-b-2 border-[#1F242B] pb-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-bold text-[#7A4FB5]">ورقة إجابة — امتحان محاكاة</div>
            <div className="text-xl font-extrabold text-[#1F242B]">{header.title}</div>
            <div className="text-sm font-bold text-[#5C6370]">
              {header.childName ? `الاسم: ${header.childName}` : ""}
              {header.gradeLevel ? ` • ${header.gradeLevel}` : ""}
              {finished ? ` • ${finished}` : ""}
              {header.durationLabel ? ` • الوقت: ${header.durationLabel}` : ""}
            </div>
          </div>
          <div className="text-center shrink-0">
            <div
              className="w-24 h-24 rounded-full flex flex-col items-center justify-center border-[8px] mx-auto"
              style={{ borderColor: grade.color }}
            >
              <div className="text-2xl font-extrabold" style={{ color: grade.color }}>
                {sheet.score}/{sheet.total}
              </div>
              <div className="text-[11px] font-bold text-[#5C6370]">{sheet.pct}%</div>
            </div>
            <div className="mt-1.5 font-extrabold" style={{ color: grade.color }} data-testid="exam-grade-label">
              التقدير: {grade.label}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="px-2.5 py-1 rounded-full bg-[#146B5E]/10 text-[#146B5E]">صح: {sheet.counts.correct}</span>
          <span className="px-2.5 py-1 rounded-full bg-[#C93B3B]/10 text-[#C93B3B]">غلط: {sheet.counts.wrong}</span>
          <span className="px-2.5 py-1 rounded-full bg-[#9A6B16]/12 text-[#9A6B16]">من غير إجابة: {sheet.counts.blank}</span>
          {sheet.units.map((u) => (
            <span key={u.name} className="px-2.5 py-1 rounded-full bg-[#F2EADB] text-[#5C6370]">
              {u.name}: {u.earned}/{u.marks} ({u.pct}%)
            </span>
          ))}
        </div>

        {sheet.total === 0 ? (
          <p className="text-sm font-bold text-[#5C6370]">مفيش أسئلة متصححة في الامتحان ده.</p>
        ) : (
          <ol className="space-y-3 list-none">
            {sheet.rows.map((row) => (
              <li
                key={row.id}
                className={`break-inside-avoid p-4 rounded-2xl border space-y-1.5 text-sm ${
                  row.status === "correct" ? "bg-[#146B5E]/5 border-[#146B5E]/25" : "bg-[#FAF6EE] border-[#E4D9C8]"
                }`}
              >
                <div className="text-[11px] font-bold text-[#5C6370] flex items-center justify-between gap-2">
                  <span>
                    {row.number}. {row.unit_name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-extrabold ${
                      row.status === "correct" ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-[#C93B3B]/10 text-[#C93B3B]"
                    }`}
                  >
                    {row.status === "correct" ? "صح ✓" : row.status === "blank" ? "ما جاوبتش" : "غلط ✗"} • الدرجة: {row.earned}/{row.marks}
                  </span>
                </div>
                <div className="font-bold text-[#1F242B] leading-relaxed whitespace-pre-wrap">{row.prompt}</div>
                {row.status === "correct" ? (
                  <div className="flex items-start gap-1.5 text-[#146B5E] font-bold">
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> إجابتك: {row.given}
                  </div>
                ) : (
                  <>
                    <div className={`flex items-start gap-1.5 font-bold ${row.status === "blank" ? "text-[#9A6B16]" : "text-[#C93B3B]"}`}>
                      {row.status === "blank" ? (
                        <MinusCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      )}
                      إجابتك: {row.given || "ما جاوبتش"}
                    </div>
                    <div className="flex items-start gap-1.5 text-[#146B5E] font-bold">
                      <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> الصح: {row.correct_answer}
                    </div>
                  </>
                )}
                {withExplanations &&
                  (showMistakeExplanation && row.status === "wrong" ? (
                    <>
                      <div className="no-print">
                        <MistakeExplanation kind="question" id={row.id} chosen={row.given} fallbackCorrect={row.correct_answer} />
                      </div>
                      {row.explanation_ar && <div className="print-only text-[#5C6370] leading-relaxed">{row.explanation_ar}</div>}
                    </>
                  ) : (
                    row.explanation_ar && <div className="text-[#5C6370] leading-relaxed">{row.explanation_ar}</div>
                  ))}
              </li>
            ))}
          </ol>
        )}

        <div className="border-t-2 border-[#1F242B] pt-3 flex flex-wrap items-center justify-between gap-2 font-extrabold text-[#1F242B]">
          <span>
            الدرجة النهائية: {sheet.score} من {sheet.total} ({sheet.pct}%)
          </span>
          <span style={{ color: grade.color }}>التقدير: {grade.label}</span>
        </div>
      </div>
    </section>
  );
}
