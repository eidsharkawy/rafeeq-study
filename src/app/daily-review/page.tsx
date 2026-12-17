"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import confetti from "canvas-confetti";
import { ArrowLeft, CalendarCheck, CheckCircle2, Home, Layers, RotateCcw, Volume2, XCircle, Gamepad2, Sprout, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { MistakeExplanation } from "@/components/learn/MistakeExplanation";
import { RewardsCelebration } from "@/components/RewardsCelebration";
import { isRightAnswer } from "@/lib/learn-shared";
import { playFeedbackSound, speakEnglish } from "@/lib/tts";
import type { ReviewItem } from "@/lib/learning";

const REASON: Record<string, { label: string; cls: string }> = {
  wrong: { label: "غلطت فيها قبل كده", cls: "bg-[#C93B3B]/10 text-[#C93B3B]" },
  due: { label: "قربت تنساها", cls: "bg-[#9A6B16]/12 text-[#9A6B16]" },
  new: { label: "من دروسك الأخيرة", cls: "bg-[#2457A7]/10 text-[#2457A7]" },
};

function ReasonTag({ item }: { item: ReviewItem }) {
  const r = REASON[item.reason] || REASON.due;
  const where = item.kind !== "word" ? item.folder_name : "";
  return (
    <>
      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${r.cls}`}>{r.label}</span>
      {where && <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F2EADB] text-[#5C6370] truncate max-w-[220px]">{where}</span>}
    </>
  );
}

function DueSummary({ summary }: { summary: { dueToday: number; dueTomorrow: number; dueThisWeek: number } | null }) {
  if (!summary) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="due-summary">
      <span className="px-3 py-1.5 rounded-full bg-[#2457A7]/10 border border-[#2457A7]/25 text-[#2457A7] text-sm font-extrabold">
        مستحق النهاردة: {summary.dueToday}
      </span>
      <span className="text-xs font-bold text-[#5C6370]">
        بكرة: {summary.dueTomorrow} • الأسبوع الجاي: {summary.dueThisWeek}
      </span>
    </div>
  );
}

function DailyReviewInner() {
  const { activeChild, soundMuted, refreshState } = useApp();
  const params = useSearchParams();
  const examId = params.get("exam");
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [summary, setSummary] = useState<{ dueToday: number; dueTomorrow: number; dueThisWeek: number } | null>(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<string>("");
  const [revealed, setRevealed] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [results, setResults] = useState<Array<{ item: ReviewItem; ok: boolean }>>([]);
  const [finished, setFinished] = useState<{ xp: number; xpWouldBe?: number; xpCapped?: number; sessionXp?: { earnedToday: number; cap: number; remaining: number } } | null>(null);
  const [sessionXp, setSessionXp] = useState<{ earnedToday: number; cap: number; remaining: number } | null>(null);
  const startedAt = useRef(Date.now());

  useEffect(() => {
    setItems(null);
    fetch(`/api/learn/daily${examId ? `?exam=${encodeURIComponent(examId)}` : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => {
        setItems(j.items || []);
        setSummary(j.summary || null);
        setSessionXp(j.sessionXp || null);
      })
      .catch(() => setItems([]));
  }, [activeChild?.id, examId]);

  const item = items?.[index];

  const record = (ok: boolean) => {
    if (!item) return;
    playFeedbackSound(ok ? "correct" : "wrong", !soundMuted);
    setResults((r) => [...r, { item, ok }]);
    fetch("/api/learn/daily", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: item.kind, id: item.id, correct: ok }),
    }).catch(() => {});
  };

  const next = async () => {
    if (!items) return;
    if (index + 1 >= items.length) {
      const score = results.filter((r) => r.ok).length;
      const res = await fetch("/api/learn/daily/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ score, total: results.length, duration_sec: Math.round((Date.now() - startedAt.current) / 1000) }),
      }).catch(() => null);
      const j = res && res.ok ? await res.json() : { xp: 0 };
      setFinished({ xp: Number(j.xp || 0), xpWouldBe: Number(j.xpWouldBe || 0), xpCapped: Number(j.xpCapped || 0), sessionXp: j.sessionXp || null });
      playFeedbackSound("complete", !soundMuted);
      if (score / Math.max(1, results.length) >= 0.6) confetti({ particleCount: 70, spread: 65, origin: { y: 0.65 } });
      refreshState();
      return;
    }
    setIndex((i) => i + 1);
    setAnswer("");
    setRevealed(false);
    setFlipped(false);
  };

  if (items === null) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;

  if (items.length === 0) {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-3 max-w-xl mx-auto">
        <CheckCircle2 className="w-12 h-12 text-[#146B5E] mx-auto" />
        <div className="font-extrabold text-xl text-[#1F242B]">مفيش حاجة محتاجة مراجعة دلوقتي 🎉</div>
        <div className="flex justify-center"><DueSummary summary={summary} /></div>
        <p className="text-sm text-[#5C6370]">حل أسئلة في دروسك، واللي تغلط فيه هيرجعلك هنا بكرة، وبعدين بعد ٣ أيام، وبعدين بعد أسبوع.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/" className="tactile-btn tactile-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي</Link>
          <Link href="/review" className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Gamepad2 className="w-4 h-4" aria-hidden="true" /> ألعاب الكلمات</Link>
        </div>
      </div>
    );
  }

  if (finished) {
    const score = results.filter((r) => r.ok).length;
    const wrong = results.filter((r) => !r.ok);
    const pct = Math.round((score / Math.max(1, results.length)) * 100);
    return (
      <div className="max-w-2xl mx-auto space-y-5" data-testid="daily-done">
        <RewardsCelebration delayMs={1200} />
        <div className="tactile-card rounded-3xl p-6 sm:p-8 text-center space-y-3">
          <div className={`w-16 h-16 mx-auto rounded-3xl flex items-center justify-center ${pct >= 80 ? "bg-[#E6A817]/20 text-[#9A6B16]" : pct >= 50 ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-[#2457A7]/10 text-[#2457A7]"}`}>{pct >= 80 ? <Trophy className="w-8 h-8" aria-hidden="true" /> : pct >= 50 ? <CheckCircle2 className="w-8 h-8" aria-hidden="true" /> : <Sprout className="w-8 h-8" aria-hidden="true" />}</div>
          <h2 className="text-2xl font-extrabold text-[#1F242B]">{examId ? "خلصت مراجعة أخطاء الامتحان" : "خلصت مراجعة النهارده!"}</h2>
          <div className="flex justify-center gap-3">
            <div className="px-4 py-3 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/25">
              <div className="text-2xl font-extrabold text-[#146B5E]">{score}/{results.length}</div>
              <div className="text-xs font-bold text-[#5C6370]">صح</div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/25">
              <div className="text-2xl font-extrabold text-[#9A6B16]">+{finished.xp}</div>
              <div className="text-xs font-bold text-[#5C6370]">XP</div>
            </div>
          </div>
          <p className="text-sm text-[#5C6370]">
            {wrong.length > 0 ? "اللي غلطت فيه هيرجعلك بكره علشان يثبت." : "كل اللي راجعته اتأجل لمعاد أبعد، برافو!"}
          </p>
          {(finished.xpCapped || 0) > 0 && (
            <p className="text-sm font-bold text-[#9A6B16]" data-testid="xp-cap-note">
              سقف XP الجلسات النهاردة اكتمل ({finished.sessionXp?.cap ?? 200} XP)، فالمراجعة دي
              {finished.xp > 0 ? ` خدت +${finished.xp} بس من +${finished.xpWouldBe}` : ` ما زودتش XP (كانت هتبقى +${finished.xpWouldBe})`}
              {" "}— XP الجلسات يرجع بكره، ومراجعتك اتحسبت في تثبيت معلوماتك.
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Link href="/" className="tactile-btn tactile-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-bold">
              <Home className="w-4 h-4" /> مذاكرتي
            </Link>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tactile-btn tactile-btn-soft inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" /> مراجعة كمان
            </button>
          </div>
        </div>
        {wrong.length > 0 && (
          <div className="tactile-card rounded-3xl p-5 space-y-2">
            <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2"><RotateCcw className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> راجع دول تاني:</h3>
            {wrong.map(({ item: w }) => (
              <div key={w.kind + w.id} className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm">
                <div className="font-bold text-[#1F242B]">
                  {w.kind === "word" ? w.word : w.kind === "card" ? w.front : w.kind === "times" ? `${w.a} × ${w.b}` : w.prompt}
                </div>
                <div className="text-[#146B5E] font-bold mt-0.5">
                  {w.kind === "word" ? w.meaning_ar : w.kind === "card" ? w.back : w.correct_answer}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!item) return null;
  const correctCount = results.filter((r) => r.ok).length;

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto">
      {!examId && <DueSummary summary={summary} />}
      {sessionXp && sessionXp.remaining <= 0 && (
        <div className="rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/30 px-4 py-3 text-sm font-bold text-[#9A6B16]" data-testid="xp-cap-warning">
          سقف XP الجلسات النهاردة اكتمل ({sessionXp.cap} XP) — المراجعة هتثبّت معلوماتك، بس XP الجلسة يرجع بكره.
        </div>
      )}
      {sessionXp && sessionXp.remaining > 0 && sessionXp.remaining < 20 && (
        <div className="rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/30 px-4 py-3 text-sm font-bold text-[#9A6B16]" data-testid="xp-cap-warning">
          فاضل {sessionXp.remaining} XP بس من سقف XP الجلسات النهاردة ({sessionXp.cap} XP).
        </div>
      )}
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>{index + 1} من {items.length}</span>
        <span>صح: {correctCount}</span>
      </div>
      <div className="h-2.5 rounded-full bg-[#F2EADB] border border-[#E4D9C8] overflow-hidden">
        <div className="h-full bg-[#2457A7] transition-all duration-300" style={{ width: `${Math.round(((index + (revealed ? 1 : 0)) / items.length) * 100)}%` }} />
      </div>

      <BattleProvider
        total={items.length}
        setKey={"daily-review:" + items.map((i) => i.id).join(",")}
        lastResult={revealed && results.length > 0 ? { key: item.id, correct: results[results.length - 1].ok } : null}
      />
      {item.kind === "question" && (
        <>
          <ChoiceQuestion
            key={item.id}
            mode="instant"
            question={item}
            value={answer}
            reveal={revealed ? item.correct_answer : undefined}
            tag={<ReasonTag item={item} />}
            onChange={(v) => {
              if (revealed) return;
              setAnswer(v);
              setRevealed(true);
              record(isRightAnswer(v, item.correct_answer));
            }}
          />
        </>
      )}

      {item.kind === "word" && (
        <div className="rafiq-q-scroll space-y-3">
          <div className="tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-2">
            <div className="flex justify-center gap-2"><ReasonTag item={item} /></div>
            <div className="text-4xl">{item.emoji}</div>
            <div className="flex items-center justify-center gap-3" dir="ltr">
              <span className="text-3xl sm:text-4xl font-extrabold font-english text-[#1F242B]">{item.word}</span>
              <button
                type="button"
                aria-label="اسمع الكلمة"
                onClick={() => speakEnglish(item.word)}
                className="tactile-btn tactile-btn-soft w-11 h-11 rounded-xl inline-flex items-center justify-center cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            </div>
            <div className="text-sm font-bold text-[#5C6370]">يعني إيه؟</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {item.options.map((opt) => {
              const right = opt === item.meaning_ar;
              const picked = answer === opt;
              let style = "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]";
              if (revealed) style = right ? "bg-[#146B5E]/15 border-[#146B5E] text-[#146B5E]" : picked ? "bg-[#C93B3B]/12 border-[#C93B3B] text-[#C93B3B]" : "bg-[#FFFDF9] border-[#E4D9C8] opacity-55";
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={revealed}
                  onClick={() => {
                    setAnswer(opt);
                    setRevealed(true);
                    record(right);
                  }}
                  className={`min-h-[52px] px-4 py-3 rounded-2xl border-2 font-bold text-lg text-right cursor-pointer disabled:cursor-default ${style}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {revealed && answer && answer !== item.meaning_ar && (
            <MistakeExplanation key={item.id + answer} kind="word" id={item.id} chosen={answer} fallbackCorrect={item.meaning_ar} />
          )}
        </div>
      )}

      {item.kind === "times" && (
        <div className="rafiq-q-scroll space-y-3">
          <div className="tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-2">
            <div className="flex justify-center gap-2"><ReasonTag item={item} /></div>
            <div className="text-4xl sm:text-5xl font-extrabold text-[#1F242B]" dir="ltr">
              {item.a} × {item.b} = ؟
            </div>
            <div className="text-sm font-bold text-[#5C6370]">عملية ضرب معاد مراجعتها جه</div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {item.options.map((opt) => {
              const right = opt === item.correct_answer;
              const picked = answer === String(opt);
              let style = "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]";
              if (revealed) style = right ? "bg-[#146B5E]/15 border-[#146B5E] text-[#146B5E]" : picked ? "bg-[#C93B3B]/12 border-[#C93B3B] text-[#C93B3B]" : "bg-[#FFFDF9] border-[#E4D9C8] opacity-55";
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={revealed}
                  onClick={() => {
                    setAnswer(String(opt));
                    setRevealed(true);
                    record(right);
                  }}
                  className={`min-h-[52px] px-4 py-3 rounded-2xl border-2 font-extrabold text-2xl cursor-pointer disabled:cursor-default ${style}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {revealed && answer && Number(answer) !== item.a * item.b && (
            <MistakeExplanation key={item.id + answer} kind="times" a={item.a} b={item.b} chosen={answer} fallbackCorrect={String(item.a * item.b)} />
          )}
        </div>
      )}

      {item.kind === "card" && (
        <div className="rafiq-q-scroll space-y-3">
          <button
            type="button"
            onClick={() => !revealed && setFlipped((f) => !f)}
            className="w-full tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-2 cursor-pointer min-h-[160px] flex flex-col items-center justify-center"
          >
            <div className="flex justify-center gap-2"><ReasonTag item={item} /></div>
            <Layers className="w-6 h-6 text-[#146B5E]" />
            <div className="text-xl sm:text-2xl font-extrabold text-[#1F242B] leading-relaxed">{item.front}</div>
            {flipped ? (
              <div className="w-full pt-3 border-t border-[#E4D9C8] text-base sm:text-lg font-bold text-[#146B5E] leading-relaxed whitespace-pre-line">{item.back}</div>
            ) : (
              <div className="text-xs font-bold text-[#5C6370]">{item.hint ? `تلميح: ${item.hint} • ` : ""}فكّر في الإجابة وبعدين اضغط علشان تقلب البطاقة</div>
            )}
          </button>
          {flipped && !revealed && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => { setRevealed(true); record(true); }}
                className="tactile-btn tactile-btn-teal min-h-[52px] rounded-2xl font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-5 h-5" /> كنت عارفها
              </button>
              <button
                type="button"
                onClick={() => { setRevealed(true); record(false); }}
                className="tactile-btn tactile-btn-soft min-h-[52px] rounded-2xl font-bold inline-flex items-center justify-center gap-2 cursor-pointer text-[#C93B3B]"
              >
                <XCircle className="w-5 h-5" /> لسه مش حافظها
              </button>
            </div>
          )}
        </div>
      )}

      {revealed && (
        <div className="rafiq-next-bar flex justify-end">
          <button
            type="button"
            onClick={next}
            className="tactile-btn tactile-btn-primary min-h-[48px] px-6 py-3 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>{index + 1 >= items.length ? "خلّص المراجعة" : "اللي بعده"}</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function DailyReviewPage() {
  return (
    <AppShell>
      <section className="rafiq-q-head tactile-card rounded-3xl p-5 sm:p-7 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-xs font-bold">
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>المراجعة الذكية</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">مراجعة اليوم</h1>
          <p className="text-sm text-[#5C6370]">اللي غلطت فيه يرجعلك بدري، واللي حافظه يتأجل أيام أكتر. ١٠ دقايق في اليوم تكفي.</p>
        </div>
        <Link href="/review" className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 min-h-[44px]"><Gamepad2 className="w-4 h-4" aria-hidden="true" /> ألعاب الكلمات</Link>
      </section>
      <Suspense fallback={<div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />}>
        <DailyReviewInner />
      </Suspense>
    </AppShell>
  );
}
