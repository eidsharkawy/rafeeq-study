"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FlaskConical,
  HelpCircle,
  Home,
  Lightbulb,
  ListChecks,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ScienceLabWorkbench } from "@/components/ScienceLabSim";
import type { ScienceLabClientView } from "@/lib/science-lab";

export default function ScienceLabPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [lab, setLab] = useState<ScienceLabClientView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [predictInput, setPredictInput] = useState("");
  const [savingPredict, setSavingPredict] = useState(false);
  const [savingCheckIdx, setSavingCheckIdx] = useState<number | null>(null);
  const [xpBanner, setXpBanner] = useState<number>(0);

  type LabOutcome =
    | { ok: true; lab: ScienceLabClientView }
    | { ok: false; error: string };

  const fetchLab = useCallback(async (): Promise<LabOutcome> => {
    try {
      const res = await fetch(`/api/science-lab/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return { ok: false, error: j.error || "التجربة غير متاحة" };
      }
      const j = (await res.json()) as { lab: ScienceLabClientView };
      return { ok: true, lab: j.lab };
    } catch {
      return { ok: false, error: "تعذر تحميل التجربة" };
    }
  }, [id]);

  const [prevIdKey, setPrevIdKey] = useState(id);
  if (prevIdKey !== id) {
    setPrevIdKey(id);
    setLoading(true);
    setError("");
  }

  useEffect(() => {
    let cancelled = false;
    fetchLab().then((outcome) => {
      if (cancelled) return;
      if (!outcome.ok) {
        setError(outcome.error);
      } else {
        setLab(outcome.lab);
        setPredictInput(outcome.lab.progress.predict_text || "");
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLab]);

  const handleReveal = async () => {
    if (!lab || lab.readOnly || savingPredict) return;
    setSavingPredict(true);
    try {
      const res = await fetch(`/api/science-lab/${encodeURIComponent(lab.id)}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          predicted: true,
          predictText: predictInput,
          reveal: true,
        }),
      });
      if (res.ok) {
        const j = await res.json();
        setLab(j.lab);
        if (j.xpAwarded > 0) {
          setXpBanner(j.xpAwarded);
          confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
        }
      }
    } finally {
      setSavingPredict(false);
    }
  };

  const handleAnswerCheck = async (index: number, answer: string) => {
    if (!lab || lab.readOnly || savingCheckIdx !== null) return;
    setSavingCheckIdx(index);
    try {
      const res = await fetch(`/api/science-lab/${encodeURIComponent(lab.id)}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checks: [{ index, answer }],
        }),
      });
      if (res.ok) {
        const j = await res.json();
        setLab(j.lab);
        if (j.xpAwarded > 0) {
          setXpBanner(j.xpAwarded);
          confetti({ particleCount: 80, spread: 70, origin: { y: 0.7 } });
        }
      }
    } finally {
      setSavingCheckIdx(null);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-4 max-w-3xl mx-auto">
          <div className="h-8 w-44 rounded-xl bg-[#F2EADB] animate-pulse" />
          <div className="h-44 rounded-3xl bg-[#F2EADB] animate-pulse" />
          <div className="h-56 rounded-3xl bg-[#F2EADB] animate-pulse" />
        </div>
      </AppShell>
    );
  }

  if (error || !lab) {
    return (
      <AppShell>
        <div className="tactile-card rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto">
          <div className="text-lg font-extrabold text-[#1F242B]">{error || "التجربة غير موجودة"}</div>
          <Link
            href="/"
            className="tactile-btn tactile-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"
          >
            <Home className="w-4 h-4" />
            <span>العودة للرئيسية</span>
          </Link>
        </div>
      </AppShell>
    );
  }

  const showReveal = lab.readOnly || lab.progress.revealed;
  const xpShown = xpBanner || lab.progress.xp;

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-5" data-testid="science-lab-page">
        {/* Top back bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={`/folder/${lab.unit_folder_id}`}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#2457A7] hover:underline"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة إلى درس: {lab.unit_name}</span>
          </Link>
          {lab.subject_folder_id && (
            <Link
              href={`/folder/${lab.subject_folder_id}`}
              className="text-xs font-bold text-[#5C6370] hover:text-[#1F242B]"
            >
              كل تجارب {lab.subject_name}
            </Link>
          )}
        </div>

        {lab.readOnly && (
          <div className="rounded-2xl bg-[#2457A7]/10 border border-[#2457A7]/25 px-4 py-3 text-xs sm:text-sm font-bold text-[#2457A7]">
            معاينة ولي الأمر (للقراءة فقط) — يسجّل الطالب توقعه وإجاباته من حسابه لكسب نقاط الخبرة.
          </div>
        )}

        {/* Header & Goal */}
        <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">
              <FlaskConical className="w-3.5 h-3.5" />
              <span>مختبر العلوم</span>
            </span>
            {lab.chapter_name && (
              <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-[#5C6370] text-xs font-bold">
                {lab.chapter_name}
              </span>
            )}
            {lab.source_pages && (
              <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-[#5C6370] text-xs font-bold">
                صفحات الكتاب: {lab.source_pages}
              </span>
            )}
            {lab.progress.completed && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#146B5E] text-[#FFFDF9] text-xs font-extrabold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>مكتملة{xpShown > 0 ? ` (+${xpShown} XP)` : ""}</span>
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">{lab.title}</h1>

          <div className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-1">
            <div className="text-xs font-extrabold text-[#2457A7]">هدف التجربة</div>
            <p className="text-sm sm:text-base font-bold text-[#1F242B] leading-relaxed">{lab.goal}</p>
          </div>
        </section>

        {/* Interactive Drag-and-Drop Virtual Science Lab */}
        <ScienceLabWorkbench lab={lab} />

        {/* Safety banner */}
        <section
          className={`rounded-3xl p-4 sm:p-5 border-2 flex items-start gap-3 ${
            lab.needs_adult
              ? "bg-[#C93B3B]/8 border-[#C93B3B]/35 text-[#1F242B]"
              : "bg-[#146B5E]/8 border-[#146B5E]/25 text-[#1F242B]"
          }`}
          data-testid="lab-safety-banner"
        >
          <ShieldAlert
            className={`w-5 h-5 shrink-0 mt-0.5 ${lab.needs_adult ? "text-[#C93B3B]" : "text-[#146B5E]"}`}
          />
          <div className="space-y-1">
            <div className={`text-sm font-extrabold ${lab.needs_adult ? "text-[#C93B3B]" : "text-[#146B5E]"}`}>
              {lab.needs_adult ? "تنبيه مهم: هذه التجربة تحتاج إشراف شخص بالغ" : "تنبيه الأمان"}
            </div>
            <p className="text-xs sm:text-sm font-bold text-[#1F242B] leading-relaxed">{lab.safety_note}</p>
          </div>
        </section>

        {/* Tools */}
        <section className="tactile-card rounded-3xl p-5 space-y-3">
          <h2 className="font-extrabold text-base text-[#1F242B] flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#C44A20]" />
            <span>الأدوات المنزلية المطلوبة</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            {lab.tools.map((tool, i) => (
              <span
                key={i}
                className="px-3.5 py-2 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs sm:text-sm font-bold text-[#1F242B]"
              >
                {tool}
              </span>
            ))}
          </div>
        </section>

        {/* Steps */}
        <section className="tactile-card rounded-3xl p-5 space-y-3">
          <h2 className="font-extrabold text-base text-[#1F242B] flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[#2457A7]" />
            <span>خطوات التجربة</span>
          </h2>
          <ol className="space-y-2.5">
            {lab.steps.map((step, idx) => (
              <li
                key={idx}
                className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex items-start gap-3"
              >
                <span className="w-7 h-7 rounded-xl bg-[#2457A7] text-[#FFFDF9] text-xs font-extrabold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <div className="flex-1 space-y-1">
                  <p className="text-sm font-bold text-[#1F242B] leading-relaxed">{step.text}</p>
                  {step.adult && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C93B3B]/12 text-[#C93B3B] text-[11px] font-extrabold">
                      <ShieldAlert className="w-3 h-3" />
                      <span>مع شخص بالغ</span>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Predict then Reveal */}
        <section className="tactile-card rounded-3xl p-5 space-y-4 border-2 border-[#9A6B16]/25" data-testid="lab-predict-section">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[#9A6B16]" />
            <h2 className="font-extrabold text-base text-[#1F242B]">توقّع قبل ما تشوف النتيجة!</h2>
          </div>

          <p className="text-sm font-bold text-[#1F242B] leading-relaxed">{lab.predict_prompt}</p>

          {!lab.readOnly && (
            <div className="space-y-3">
              <textarea
                rows={2}
                maxLength={300}
                value={predictInput}
                onChange={(e) => setPredictInput(e.target.value)}
                disabled={lab.progress.revealed}
                placeholder="اكتب توقعك هنا بجملة قصيرة (أو اضغط مباشرة على كشف النتيجة)..."
                className="w-full px-4 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#9A6B16] disabled:opacity-75"
              />
              {!lab.progress.revealed && (
                <button
                  type="button"
                  onClick={handleReveal}
                  disabled={savingPredict}
                  data-testid="lab-reveal-btn"
                  className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Eye className="w-4 h-4" />
                  <span>{savingPredict ? "جاري التسجيل..." : "سجّل توقعي واكشف النتيجة"}</span>
                </button>
              )}
            </div>
          )}

          {showReveal && (
            <div className="space-y-3 pt-2 border-t border-[#E4D9C8]" data-testid="lab-reveal-content">
              {lab.predict_reveal && (
                <div className="p-4 rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/25 space-y-1">
                  <div className="text-xs font-extrabold text-[#9A6B16]">نتيجة التوقع</div>
                  <p className="text-sm font-bold text-[#1F242B] leading-relaxed">{lab.predict_reveal}</p>
                </div>
              )}
              {lab.observe && (
                <div className="p-4 rounded-2xl bg-[#2457A7]/8 border border-[#2457A7]/20 space-y-1">
                  <div className="text-xs font-extrabold text-[#2457A7]">ماذا ستلاحظ؟</div>
                  <p className="text-sm font-bold text-[#1F242B] leading-relaxed">{lab.observe}</p>
                </div>
              )}
              {lab.explanation && (
                <div className="p-4 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/25 space-y-1">
                  <div className="text-xs font-extrabold text-[#146B5E] inline-flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>التفسير العلمي</span>
                  </div>
                  <p className="text-sm font-bold text-[#1F242B] leading-relaxed">{lab.explanation}</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Check Questions */}
        {showReveal && lab.checks.length > 0 && (
          <section className="tactile-card rounded-3xl p-5 space-y-4" data-testid="lab-checks-section">
            <h2 className="font-extrabold text-base text-[#1F242B] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#7A4FB5]" />
              <span>اختبر فهمك ({lab.checks.length} أسئلة)</span>
            </h2>

            <div className="space-y-4">
              {lab.checks.map((q) => {
                const answered = q.student_answer.trim().length > 0;
                return (
                  <div key={q.index} className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-3">
                    <div className="text-sm font-extrabold text-[#1F242B]">
                      {q.index + 1}. {q.prompt}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt) => {
                        const isPicked = q.student_answer === opt;
                        const isRightOpt = q.correct === opt;
                        let cls = "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B] hover:border-[#2457A7]";
                        if (lab.readOnly && isRightOpt) {
                          cls = "border-[#146B5E] bg-[#146B5E]/10 text-[#146B5E]";
                        } else if (answered) {
                          if (isRightOpt) cls = "border-[#146B5E] bg-[#146B5E]/12 text-[#146B5E]";
                          else if (isPicked) cls = "border-[#C93B3B] bg-[#C93B3B]/10 text-[#C93B3B]";
                        }
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={lab.readOnly || answered || savingCheckIdx !== null}
                            onClick={() => handleAnswerCheck(q.index, opt)}
                            className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border-2 text-right text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    {(answered || lab.readOnly) && q.explanation && (
                      <div
                        className={`text-xs font-bold px-3 py-2 rounded-xl flex items-start gap-2 ${
                          lab.readOnly || q.is_correct
                            ? "bg-[#146B5E]/10 text-[#146B5E]"
                            : "bg-[#C93B3B]/10 text-[#C93B3B]"
                        }`}
                      >
                        {lab.readOnly || q.is_correct ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span>
                          {!lab.readOnly && !q.is_correct && q.correct ? `الإجابة الصحيحة: ${q.correct} — ` : ""}
                          {q.explanation}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Completion summary */}
        {lab.progress.completed && !lab.readOnly && (
          <section className="tactile-card rounded-3xl p-5 bg-[#146B5E]/8 border-2 border-[#146B5E]/35 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-base font-extrabold text-[#146B5E]">
                أحسنت! أتممت تجربة المختبر ({lab.progress.checks_correct} / {lab.progress.checks_total} إجابات صحيحة)
              </div>
              {xpShown > 0 && (
                <div className="text-xs font-extrabold text-[#1F242B]">حصلت على +{xpShown} نقطة خبرة (XP)</div>
              )}
            </div>
            <Link
              href={`/folder/${lab.unit_folder_id}`}
              className="tactile-btn tactile-btn-teal px-5 py-2.5 rounded-2xl text-sm font-extrabold"
            >
              العودة للدرس
            </Link>
          </section>
        )}
      </div>
    </AppShell>
  );
}
