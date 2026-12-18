"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DateField } from "@/components/DateField";
import { CalendarDays, CheckCircle2, ClipboardList, PartyPopper, Trash2, BookOpen, ChevronLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { normalizeAnswer } from "@/lib/learn-shared";
import type { ExamPlanAnswer, ExamPlanDaySet, ExamStudyPlanView, TodayExamStudyPlan } from "@/lib/exam-study-plan";
import type { ExamSubjectOption } from "@/lib/learning";

/**
 * خطة مذاكرة ذكية حسب الامتحان: إدخال مادة وتاريخ امتحان، والخطة بتتوزع
 * على الأيام المتبقية السبت–الخميس (الجمعة إجازة) حسب ضعف كل وحدة.
 * ولي الأمر بيختار الطفل وينشئ الخطة، والطالب بينفذ مجموعة النهارده.
 */

function DayRunner({ planId, onDone }: { planId: string; onDone: () => void }) {
  const [set, setSet] = useState<ExamPlanDaySet | null | undefined>(undefined);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState<string | undefined>(undefined);
  const [answers, setAnswers] = useState<ExamPlanAnswer[]>([]);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/exam-study-plan?set=${encodeURIComponent(planId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => active && setSet((j?.set as ExamPlanDaySet | null) ?? null))
      .catch(() => active && setSet(null));
    return () => {
      active = false;
    };
  }, [planId]);

  if (set === undefined) return <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (!set || set.items.length === 0) {
    return (
      <p className="text-sm font-bold text-[#5C6370]">
        مفيش مجموعة النهارده للخطة دي. الجمعة إجازة، وباقي أيام الخطة المجموعة بتظهر هنا.
      </p>
    );
  }
  if (finished || set.status === "done") {
    const score = answers.filter((a) => a.correct).length;
    return (
      <div className="space-y-2">
        <p className="font-extrabold text-[#146B5E] flex items-center gap-2">
          <PartyPopper className="w-5 h-5" /> خلصت مراجعة النهارده في {set.subjectName}
        </p>
        {answers.length > 0 && (
          <p className="text-sm font-bold text-[#5C6370]">
            جبت {score} من {answers.length}. {set.countdownLabel} — كمّل بكرة على الخطة.
          </p>
        )}
      </div>
    );
  }

  const item = set.items[index];
  const prompt = item.kind === "question" ? item.prompt : `ما معنى: ${item.word}`;
  const choose = (v: string) => {
    if (reveal !== undefined) return;
    setValue(v);
    setReveal(item.answer);
    setAnswers((prev) => [...prev, { kind: item.kind, id: item.id, correct: normalizeAnswer(v) === normalizeAnswer(item.answer) }]);
  };
  const next = async () => {
    if (index + 1 < set.items.length) {
      setIndex(index + 1);
      setValue("");
      setReveal(undefined);
      return;
    }
    await fetch("/api/exam-study-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "complete", planId, day: set.day, answers }),
    }).catch(() => null);
    setFinished(true);
    onDone();
  };

  return (
    <div className="rafiq-wowfit space-y-3" data-testid="exam-plan-runner">
      <p className="text-sm font-bold text-[#5C6370]">
        {set.kind === "final" ? "مراجعة أخيرة شاملة" : `تركيز النهارده: ${set.focusLabel}`} • سؤال {index + 1} من {set.items.length}
        {item.unit ? ` • ${item.unit}` : ""} • {set.countdownLabel}
      </p>
      <BattleProvider
        total={set.items.length}
        setKey={`exam-plan:${planId}:${set.day}`}
        lastResult={reveal !== undefined ? { key: item.id, correct: normalizeAnswer(value) === normalizeAnswer(item.answer) } : null}
      />
      <ChoiceQuestion
        question={{ id: item.id, question_type: item.kind === "question" ? item.question_type : "mcq", prompt, options: item.options }}
        value={value}
        onChange={choose}
        reveal={reveal}
        mode="instant"
        explainKind={item.kind}
      />
      {reveal !== undefined && (
        <div className="rafiq-next-sticky flex justify-end">
        <button
          type="button"
          onClick={next}
          className="inline-flex min-h-[52px] items-center gap-1.5 rounded-2xl bg-[#146B5E] text-white font-bold px-6 py-3 cursor-pointer shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4" /> {index + 1 < set.items.length ? "اللي بعده" : "خلّصت"}
        </button>
        </div>
      )}
    </div>
  );
}

export default function ExamPlanPage() {
  const { authenticated, studentAuthenticated, childrenList, activeChild } = useApp();
  const [childId, setChildId] = useState("");
  const [plans, setPlans] = useState<ExamStudyPlanView[] | null>(null);
  const [subjects, setSubjects] = useState<ExamSubjectOption[]>([]);
  const [today, setToday] = useState<TodayExamStudyPlan | null>(null);
  const [subjectId, setSubjectId] = useState("");
  const [examDate, setExamDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedPlan, setSelectedPlan] = useState("");

  const targetChildId = authenticated ? childId || activeChild?.id || "" : "";
  const todayKey = useMemo(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date()), []);

  type PlansPayload = {
    plans?: ExamStudyPlanView[];
    subjects?: ExamSubjectOption[];
    today?: TodayExamStudyPlan | null;
  } | null;

  const fetchPlans = useCallback(async (): Promise<PlansPayload> => {
    const url = authenticated && targetChildId ? `/api/exam-study-plan?childId=${encodeURIComponent(targetChildId)}` : "/api/exam-study-plan";
    return (await fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as PlansPayload;
  }, [authenticated, targetChildId]);

  const applyPlans = useCallback((j: PlansPayload) => {
    setPlans((j?.plans as ExamStudyPlanView[]) || []);
    setSubjects((j?.subjects as ExamSubjectOption[]) || []);
    setToday((j?.today as TodayExamStudyPlan | null) ?? null);
    if (j?.subjects?.[0]) setSubjectId((prev) => prev || (j.subjects as ExamSubjectOption[])[0].id);
    const wanted = new URLSearchParams(window.location.search).get("plan") || "";
    setSelectedPlan((prev) => prev || wanted || j?.today?.items?.[0]?.planId || j?.plans?.[0]?.id || "");
  }, []);

  const load = useCallback(async () => {
    applyPlans(await fetchPlans());
  }, [fetchPlans, applyPlans]);

  useEffect(() => {
    let cancelled = false;
    fetchPlans().then((j) => {
      if (!cancelled) applyPlans(j);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPlans, applyPlans, activeChild?.id]);

  const create = async () => {
    if (!subjectId || !examDate) {
      setError("اختار المادة وتاريخ الامتحان الأول");
      return;
    }
    setBusy(true);
    setError("");
    const res = await fetch("/api/exam-study-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        subjectId,
        examDate,
        ...(authenticated && targetChildId ? { childId: targetChildId } : {}),
      }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) {
      setError(j.error || "معرفناش نعمل الخطة، جرّب تاني");
      return;
    }
    setSelectedPlan(j.plan?.id || "");
    load();
  };

  const disable = async (planId: string) => {
    await fetch("/api/exam-study-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "disable",
        planId,
        ...(authenticated && targetChildId ? { childId: targetChildId } : {}),
      }),
    }).catch(() => null);
    load();
  };

  const selected = plans?.find((p) => p.id === selectedPlan) || plans?.[0] || null;

  return (
    <AppShell>
      <div className="space-y-5">
        <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7A4FB5]/10 text-[#7A4FB5] text-xs font-bold">
            <ClipboardList className="w-3.5 h-3.5" /> خطة مذاكرة ذكية
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">عندك امتحان؟ نرتب المراجعة لحد يومه</h1>
          <p className="text-sm text-[#5C6370]">
            اختار المادة وتاريخ الامتحان، وهنوزع مراجعة الوحدات على الأيام اللي فاضلة من السبت للخميس (الجمعة إجازة)،
            الوحدات الضعيفة تاخد أيام وأسئلة أكتر، وآخر يوم مراجعة أخيرة شاملة خفيفة.
          </p>
        </section>

        <section className="tactile-card rounded-3xl p-5 space-y-4">
          <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#7A4FB5]" /> امتحان جديد
          </h2>
          {authenticated && childrenList.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {childrenList.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChildId(c.id)}
                  className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                    c.id === targetChildId ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                  }`}
                >
                  {c.avatar} {c.name}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {subjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSubjectId(s.id)}
                className={`min-h-[44px] px-4 py-2 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                  s.id === subjectId ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                }`}
              >
                {s.name} <span className="text-xs opacity-70">({s.questions})</span>
              </button>
            ))}
            {plans !== null && subjects.length === 0 && (
              <p className="text-sm font-bold text-[#5C6370]">لسه مفيش مواد فيها أسئلة كفاية علشان نعمل خطة.</p>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="block text-xs font-bold text-[#5C6370]">تاريخ الامتحان</span>
              <DateField
                testId="exam-plan-date"
                value={examDate}
                onChange={setExamDate}
                yearFrom={Number(todayKey.slice(0, 4))}
                yearTo={Number(todayKey.slice(0, 4)) + 2}
                selectClassName="min-h-[48px] px-2.5 rounded-2xl border-2 border-[#E4D9C8] bg-[#FFFDF9] font-bold text-[#1F242B] cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={create}
              disabled={busy || !subjectId || !examDate}
              data-testid="create-exam-plan"
              className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-bold disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
            >
              <CalendarDays className="w-4 h-4" aria-hidden="true" /> {busy ? "بنرتب الخطة..." : "اعمل الخطة"}
            </button>
            <Link href="/exam" className="text-sm font-bold text-[#2457A7] inline-flex items-center gap-1.5 min-h-[44px]">
              <ClipboardList className="w-4 h-4" aria-hidden="true" /> أو جرّب امتحان محاكاة دلوقتي <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
          {error && <p className="text-sm font-bold text-[#C93B3B]">{error}</p>}
        </section>

        {plans === null ? (
          <div className="h-48 rounded-3xl bg-[#F2EADB] animate-pulse" />
        ) : plans.length === 0 ? (
          <section className="tactile-card rounded-3xl p-6 text-sm font-bold text-[#5C6370]">
            مفيش خطط امتحانات شغالة. اعمل أول خطة من فوق وهتظهر هنا يوم بيوم.
          </section>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {plans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlan(p.id)}
                  className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                    selected?.id === p.id ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                  }`}
                >
                  {p.subjectName} — {p.countdownLabel}
                </button>
              ))}
            </div>

            {selected && (
              <section className="tactile-card rounded-3xl p-5 space-y-4" data-testid="exam-plan-detail">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-extrabold text-[#1F242B] text-lg flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-[#7A4FB5] shrink-0" aria-hidden="true" />
                      خطة {selected.subjectName} — {selected.countdownLabel}
                    </h2>
                    <p className="text-xs font-bold text-[#5C6370]">
                      الامتحان {selected.examWeekday} {selected.examDate} • فاضل {selected.studyDaysLeft} أيام مراجعة (الجمعة إجازة)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => disable(selected.id)}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#C93B3B] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" /> وقّف الخطة
                  </button>
                </div>

                {studentAuthenticated && !authenticated && today?.items.some((i) => i.planId === selected.id) && (
                  <div className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4">
                    <DayRunner planId={selected.id} onDone={load} />
                  </div>
                )}

                <ol className="space-y-2 list-none">
                  {selected.days.map((d) => (
                    <li
                      key={d.day}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm ${
                        d.day === todayKey
                          ? "border-[#7A4FB5]/50 bg-[#7A4FB5]/8"
                          : d.status === "done"
                            ? "border-[#146B5E]/30 bg-[#146B5E]/5"
                            : "border-[#E4D9C8] bg-[#FFFDF9]"
                      }`}
                    >
                      <span className="font-bold text-[#1F242B]">
                        {d.weekday} {d.day}
                        {d.day === todayKey ? " (النهارده)" : ""} — {d.focusLabel}
                        {d.units.some((u) => u.source === "weak") && (
                          <span className="text-[#C93B3B] text-xs"> • نقطة ضعف</span>
                        )}
                      </span>
                      <span className="text-xs font-bold text-[#5C6370]">
                        {d.status === "done"
                          ? `خلصت${d.total ? ` (${d.score}/${d.total})` : ""} ✓`
                          : `${d.setSize} أسئلة`}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
