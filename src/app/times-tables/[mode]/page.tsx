"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Award, Check, Lock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { useTimesEligible } from "@/components/times/TimesHub";
import { QuizRunner, type RunnerAnswer } from "@/components/times/QuizRunner";
import { StepBlanks, StepFlashcards, StepPattern, StepSeeHear } from "@/components/times/TableSteps";
import {
  FINAL_TEST_SIZE,
  MASTERY_ACCURACY,
  MASTERY_AVG_MS,
  SPEED_SECONDS,
  buildFinalTest,
  buildMixed,
  buildTableTest,
  factAnswer,
  type Fact,
} from "@/lib/times-content";
import { timesPost, useTimesState } from "@/lib/times-client";

const STEP_TITLES = ["شوف واسمع", "اكتشف النمط", "كمّل الفراغات", "كروت الحفظ", "الاختبار"];

interface RunResult {
  passed?: boolean;
  correct: number;
  total: number;
  avgMs?: number;
  score?: number;
  best?: number;
  newBest?: boolean;
  nextUnlocked?: number | null;
  certificateEarned?: boolean;
  results: Array<{ a: number; b: number; given: number | null; correct: boolean; ms: number }>;
}

export default function TimesModePage() {
  const params = useParams<{ mode: string }>();
  const mode = params.mode;
  const eligible = useTimesEligible();
  const { authLoaded } = useApp();
  const { state, error, loading, reload } = useTimesState(eligible);

  return (
    <AppShell>
      <div className="mb-4 flex items-center justify-between">
        <Link href="/times-tables" className="text-sm font-bold text-[#2457A7]">← جدول الضرب</Link>
      </div>
      {!eligible ? (
        authLoaded ? <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">جدول الضرب متاح لطلاب الابتدائي والإعدادي بس.</div> : null
      ) : loading ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : error || !state ? (
        <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#C93B3B]">{error || "تعذر التحميل"}</div>
      ) : mode === "speed" ? (
        <SpeedMode state={state} reload={reload} />
      ) : mode === "review" ? (
        <ReviewMode reload={reload} />
      ) : mode === "final" ? (
        <FinalMode state={state} reload={reload} />
      ) : mode === "certificate" ? (
        <CertificateMode state={state} />
      ) : /^\d+$/.test(mode) ? (
        <TableMode n={Number(mode)} state={state} reload={reload} />
      ) : (
        <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">الصفحة دي مش موجودة.</div>
      )}
    </AppShell>
  );
}

type State = NonNullable<ReturnType<typeof useTimesState>["state"]>;

function ResultCard({ result, title, children }: { result: RunResult; title: string; children?: React.ReactNode }) {
  const wrong = result.results.filter((r) => !r.correct);
  return (
    <div className="tactile-card rounded-3xl p-6 space-y-4 text-center max-w-md mx-auto" data-testid="times-result">
      <div className="text-5xl">{result.passed === false ? "💪" : "🎉"}</div>
      <h2 className="text-xl font-extrabold text-[#1F242B]">{title}</h2>
      <p className="text-sm font-bold text-[#5C6370]">
        صح {result.correct} من {result.total}
        {result.avgMs !== undefined && <> • متوسط الإجابة {(result.avgMs / 1000).toFixed(1)} ث</>}
      </p>
      {wrong.length > 0 && (
        <div className="text-right">
          <div className="text-xs font-bold text-[#C93B3B] mb-1.5">اللي غلطت فيه (هيرجع لك في المراجعة):</div>
          <div dir="ltr" className="flex flex-wrap gap-1.5 justify-end">
            {wrong.map((w, i) => (
              <span key={i} className="px-2.5 py-1 rounded-xl bg-[#C93B3B]/10 text-[#C93B3B] text-sm font-extrabold tabular-nums">
                {w.a} × {w.b} = {factAnswer(w)}
              </span>
            ))}
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

function TableMode({ n, state, reload }: { n: number; state: State; reload: () => Promise<void> }) {
  const table = state.tables.find((t) => t.n === n);
  const [view, setView] = useState<number | null>(null);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [err, setErr] = useState("");
  const testFacts = useMemo(() => buildTableTest(n), [n, testing]); // eslint-disable-line react-hooks/exhaustive-deps

  const finishTest = useCallback(
    async (answers: RunnerAnswer[]) => {
      setTesting(false);
      const r = await timesPost<RunResult>({ action: "test", table: n, answers });
      if (!r.ok) {
        setErr(r.data.error || "تعذر حفظ الاختبار");
        return;
      }
      setResult(r.data as RunResult);
      await reload();
    },
    [n, reload]
  );

  if (!table) return <div className="tactile-card rounded-3xl p-6 text-center font-bold">جدول غير موجود.</div>;
  if (!table.unlocked) {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="times-locked">
        <Lock className="w-10 h-10 mx-auto text-[#5C6370]" />
        <p className="font-extrabold text-[#1F242B]">جدول {n} مقفول</p>
        <p className="text-sm text-[#5C6370] font-bold">أتقن جدول {n - 1} الأول عشان يتفتح.</p>
        <Link href={`/times-tables/${n - 1}`} className="tactile-btn tactile-btn-primary inline-flex min-h-[44px] px-4 items-center rounded-2xl text-sm font-bold">روح لجدول {n - 1}</Link>
      </div>
    );
  }

  const currentStep = Math.min(table.stepsDone + 1, 5);
  const step = view ?? currentStep;
  const completeStep = async (s: number) => {
    const r = await timesPost({ action: "step", table: n, step: s });
    if (!r.ok) {
      setErr(r.data.error || "تعذر الحفظ");
      return;
    }
    setErr("");
    setView(null);
    await reload();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1F242B] flex items-center gap-2">
          <span>✖️</span>
          <span>جدول {n}</span>
          {table.mastered && <span className="text-xs px-2.5 py-1 rounded-full bg-[#146B5E]/15 text-[#146B5E]">متقن ✅</span>}
        </h1>
      </div>
      <div className="flex flex-wrap gap-2" data-testid="times-steps">
        {STEP_TITLES.map((title, i) => {
          const s = i + 1;
          const done = s <= table.stepsDone || (s === 5 && table.mastered);
          const reachable = s <= table.stepsDone + 1;
          return (
            <button
              key={title}
              type="button"
              disabled={!reachable}
              onClick={() => {
                setResult(null);
                setTesting(false);
                setView(s);
              }}
              data-testid={`times-step-${s}`}
              className={`min-h-[44px] px-3.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 border-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                step === s ? "border-[#C44A20] bg-[#C44A20]/10 text-[#C44A20]" : done ? "border-[#146B5E]/50 bg-[#146B5E]/10 text-[#146B5E]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#5C6370]"
              }`}
            >
              {done ? <Check className="w-3.5 h-3.5" /> : <span>{s}</span>}
              <span>{title}</span>
            </button>
          );
        })}
      </div>
      {err && <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]">{err}</div>}

      <div className="tactile-card rounded-3xl p-4 sm:p-6" data-testid="times-step-body">
        {step === 1 && <StepSeeHear key={`s1-${n}`} n={n} onDone={() => completeStep(1)} />}
        {step === 2 && <StepPattern key={`s2-${n}`} n={n} onDone={() => completeStep(2)} />}
        {step === 3 && <StepBlanks key={`s3-${n}`} n={n} onDone={() => completeStep(3)} />}
        {step === 4 && <StepFlashcards key={`s4-${n}`} n={n} onDone={() => completeStep(4)} />}
        {step === 5 &&
          (result ? (
            <ResultCard result={result} title={result.passed ? `أتقنت جدول ${n}! 🏆` : "قربت! حاول تاني"}>
              <p className="text-xs text-[#5C6370] font-bold">
                الإتقان = {Math.round(MASTERY_ACCURACY * 100)}% صح ومتوسط الإجابة أقل من {MASTERY_AVG_MS / 1000} ثواني.
              </p>
              <div className="flex flex-wrap gap-2 justify-center">
                {result.passed && result.nextUnlocked ? (
                  <Link href={`/times-tables/${result.nextUnlocked}`} className="tactile-btn tactile-btn-primary min-h-[44px] px-4 inline-flex items-center rounded-2xl text-sm font-bold">
                    جدول {result.nextUnlocked} اتفتح ←
                  </Link>
                ) : null}
                {result.passed && !result.nextUnlocked ? (
                  <Link href="/times-tables/final" className="tactile-btn tactile-btn-primary min-h-[44px] px-4 inline-flex items-center rounded-2xl text-sm font-bold">الاختبار الشامل ←</Link>
                ) : null}
                {!result.passed && (
                  <button type="button" onClick={() => { setResult(null); setTesting(true); }} className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-2xl text-sm font-bold cursor-pointer">
                    جرّب تاني
                  </button>
                )}
              </div>
            </ResultCard>
          ) : testing ? (
            <QuizRunner key={`t-${n}-${testFacts.length}`} facts={testFacts} onFinish={finishTest} />
          ) : (
            <div className="text-center space-y-4 max-w-md mx-auto" data-testid="times-test-intro">
              <div className="text-5xl">📝</div>
              <h2 className="text-lg font-extrabold text-[#1F242B]">اختبار جدول {n}</h2>
              <p className="text-sm text-[#5C6370] font-bold leading-relaxed">
                12 سؤال. لازم تجاوب {Math.round(MASTERY_ACCURACY * 100)}% صح، ومتوسط وقتك أقل من {MASTERY_AVG_MS / 1000} ثواني للسؤال.
                {table.bestAvgMs > 0 && <> أحسن متوسط ليك: {(table.bestAvgMs / 1000).toFixed(1)} ث.</>}
              </p>
              <button type="button" onClick={() => setTesting(true)} data-testid="times-start-test" className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl text-sm font-extrabold cursor-pointer">
                ابدأ الاختبار
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}

function SpeedMode({ state, reload }: { state: State; reload: () => Promise<void> }) {
  // Parent-chosen focus: the speed round draws only from that table (when
  // mastered); otherwise from every mastered table.
  const focusMastered = state.focus > 0 && state.tables.some((t) => t.n === state.focus && t.mastered);
  const masteredTables = focusMastered
    ? [state.focus]
    : state.tables.filter((t) => t.mastered).map((t) => t.n);
  const [phase, setPhase] = useState<"intro" | "run" | "done">("intro");
  const [facts, setFacts] = useState<Fact[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [err, setErr] = useState("");

  const finish = useCallback(
    async (answers: RunnerAnswer[]) => {
      setPhase("done");
      if (answers.length === 0) {
        setResult({ correct: 0, total: 0, score: 0, best: state.speedBest, results: [] });
        return;
      }
      const r = await timesPost<RunResult & { attempted: number }>({ action: "speed", answers });
      if (!r.ok) {
        setErr(r.data.error || "تعذر حفظ النتيجة");
        return;
      }
      const d = r.data as RunResult & { attempted: number };
      setResult({ ...d, correct: d.score ?? 0, total: d.attempted });
      await reload();
    },
    [reload, state.speedBest]
  );

  if (masteredTables.length === 0) {
    return <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">أتقن جدول واحد على الأقل الأول عشان تلعب تحدي السرعة.</div>;
  }
  if (phase === "run") return <QuizRunner facts={facts} timeLimitSec={SPEED_SECONDS} showCorrection={false} onFinish={finish} />;
  if (phase === "done") {
    return (
      <div className="space-y-3">
        {err && <div className="p-3 rounded-2xl bg-[#C93B3B]/10 text-xs font-bold text-[#C93B3B]">{err}</div>}
        {result ? (
          <ResultCard result={result} title={result.newBest ? "رقم قياسي جديد! 🏅" : "خلص الوقت!"}>
            <p className="text-2xl font-extrabold text-[#C44A20]" data-testid="speed-score">{result.score ?? 0} إجابة صح</p>
            <p className="text-sm font-bold text-[#5C6370]">أحسن نتيجة: {result.best ?? 0}</p>
            <button type="button" onClick={() => { setResult(null); setFacts(buildMixed(masteredTables, 200)); setPhase("run"); }} className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-2xl text-sm font-bold cursor-pointer">العب تاني</button>
          </ResultCard>
        ) : (
          <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" />
        )}
      </div>
    );
  }
  return (
    <div className="tactile-card rounded-3xl p-6 text-center space-y-4 max-w-md mx-auto" data-testid="speed-intro">
      <div className="text-5xl">⚡</div>
      <h1 className="text-xl font-extrabold text-[#1F242B]">تحدي السرعة</h1>
      <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
        دقيقة واحدة أسئلة مختلطة من {focusMastered ? `جدول ${state.focus} اللي اختاره ولي الأمر` : `الجداول اللي أتقنتها (${masteredTables.join("، ")})`}. جاوب على أكبر عدد صح!
      </p>
      <p className="text-sm font-extrabold text-[#146B5E]">أحسن نتيجة ليك: {state.speedBest}</p>
      <button type="button" onClick={() => { setFacts(buildMixed(masteredTables, 200)); setPhase("run"); }} data-testid="speed-start" className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl text-sm font-extrabold cursor-pointer">ابدأ الدقيقة</button>
    </div>
  );
}

function ReviewMode({ reload }: { reload: () => Promise<void> }) {
  const [facts, setFacts] = useState<Fact[] | null>(null);
  const [phase, setPhase] = useState<"load" | "run" | "done">("load");
  const [result, setResult] = useState<RunResult | null>(null);

  React.useEffect(() => {
    fetch("/api/times-tables?view=review", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const due = (d.due || []) as Fact[];
        setFacts(due);
        setPhase(due.length ? "run" : "done");
      })
      .catch(() => setPhase("done"));
  }, []);

  const finish = useCallback(
    async (answers: RunnerAnswer[]) => {
      setPhase("done");
      const r = await timesPost<RunResult>({ action: "review", answers });
      if (r.ok) {
        setResult(r.data as RunResult);
        await reload();
      }
    },
    [reload]
  );

  if (phase === "load") return <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (phase === "run" && facts) return <QuizRunner facts={facts} onFinish={finish} />;
  if (result) {
    return (
      <ResultCard result={result} title="خلصت مراجعة النهارده 👏">
        <p className="text-xs font-bold text-[#5C6370]">اللي جاوبته صح هيرجع بعد فترة أطول (١ يوم ← ٣ أيام ← ٧ أيام)، واللي غلطت فيه هيرجع بكرة.</p>
      </ResultCard>
    );
  }
  return <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">مفيش مراجعة مستحقة النهارده. 🎉</div>;
}

function FinalMode({ state, reload }: { state: State; reload: () => Promise<void> }) {
  const [phase, setPhase] = useState<"intro" | "run" | "done">("intro");
  const [facts, setFacts] = useState<Fact[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [err, setErr] = useState("");

  const finish = useCallback(
    async (answers: RunnerAnswer[]) => {
      setPhase("done");
      const r = await timesPost<RunResult>({ action: "final", answers });
      if (!r.ok) {
        setErr(r.data.error || "تعذر حفظ الاختبار");
        return;
      }
      setResult(r.data as RunResult);
      await reload();
    },
    [reload]
  );

  if (!state.allMastered) {
    return <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">الاختبار الشامل بيتفتح بعد ما تتقن كل الجداول من 2 لـ 12.</div>;
  }
  if (phase === "run") return <QuizRunner facts={facts} onFinish={finish} />;
  if (phase === "done") {
    return result ? (
      <ResultCard result={result} title={result.passed ? "مبروك! حافظ جدول الضرب 🎓" : "قربت! حاول تاني"}>
        {result.passed ? (
          <Link href="/times-tables/certificate" className="tactile-btn tactile-btn-primary min-h-[44px] px-5 inline-flex items-center rounded-2xl text-sm font-bold">شوف الشهادة</Link>
        ) : (
          <button type="button" onClick={() => { setResult(null); setFacts(buildFinalTest()); setPhase("run"); }} className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-2xl text-sm font-bold cursor-pointer">جرّب تاني</button>
        )}
      </ResultCard>
    ) : (
      <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#C93B3B]">{err || "جاري الحفظ..."}</div>
    );
  }
  return (
    <div className="tactile-card rounded-3xl p-6 text-center space-y-4 max-w-md mx-auto" data-testid="final-intro">
      <div className="text-5xl">🎓</div>
      <h1 className="text-xl font-extrabold text-[#1F242B]">الاختبار الشامل</h1>
      <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
        {FINAL_TEST_SIZE} سؤال من كل الجداول. لازم {Math.round(MASTERY_ACCURACY * 100)}% صح ومتوسط أقل من {MASTERY_AVG_MS / 1000} ثواني للسؤال، وتاخد شهادة «حافظ جدول الضرب».
      </p>
      <button type="button" onClick={() => { setFacts(buildFinalTest()); setPhase("run"); }} data-testid="final-start" className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl text-sm font-extrabold cursor-pointer">ابدأ</button>
    </div>
  );
}

function CertificateMode({ state }: { state: State }) {
  const { activeChild } = useApp();
  if (!state.certificate.earned) {
    return <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">الشهادة بتتفتح بعد النجاح في الاختبار الشامل.</div>;
  }
  const date = state.certificate.earnedAt
    ? new Intl.DateTimeFormat("ar-EG", { dateStyle: "long", timeZone: "Asia/Riyadh" }).format(new Date(state.certificate.earnedAt))
    : "";
  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="rounded-3xl border-[6px] border-double border-[#C44A20] bg-[#FFFDF9] p-8 sm:p-12 text-center space-y-4 shadow-sm" data-testid="times-certificate">
        <div className="text-5xl">🏅</div>
        <div className="text-sm font-bold text-[#5C6370] tracking-wide">شهادة تقدير</div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#C44A20]">حافظ جدول الضرب</h1>
        <p className="text-base text-[#5C6370] font-bold">تشهد «رفيق المذاكرة» بأن</p>
        <div className="text-3xl font-extrabold text-[#1F242B]">{activeChild?.name}</div>
        <p className="text-sm sm:text-base text-[#1F242B] font-bold leading-relaxed">
          أتقن جداول الضرب من ٢ إلى ١٢ بدقة وسرعة، ونجح في الاختبار الشامل.
        </p>
        <div className="text-xs font-bold text-[#5C6370]">{date}</div>
      </div>
      <div className="flex justify-center gap-3 print:hidden">
        <button type="button" onClick={() => window.print()} className="tactile-btn tactile-btn-soft min-h-[44px] px-5 rounded-2xl text-sm font-bold cursor-pointer">
          <Award className="w-4 h-4 inline ml-1" />
          طباعة
        </button>
      </div>
    </div>
  );
}
