"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Brain, ChevronLeft, Lock, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { NewBadge } from "@/components/NewBadge";
import { BattleProvider } from "@/components/learn/BattleArena";

interface Q { id: string; prompt: string; options: string[]; folderName: string; difficulty: number }
interface Payload { unlocked: boolean; questions: Q[]; masteredWords: number }
interface Result { correct: number; total: number; xp: number; results: Array<{ id: string; ok: boolean; correctAnswer: string; explanation: string }> }

/** أسئلة تحدي للأذكياء: مستوى أصعب اختياري بعد الإتقان. */
export default function ChallengePlusPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/learn/challenge-plus", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);

  const submit = async () => {
    if (!data) return;
    setBusy(true);
    const res = await fetch("/api/learn/challenge-plus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: data.questions.map((q) => ({ id: q.id, answer: answers[q.id] || "" })) }),
    }).catch(() => null);
    if (res?.ok) setResult(await res.json());
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="max-w-2xl mx-auto space-y-4 pb-8">
        <h1 className="text-2xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
          <span className="w-11 h-11 rounded-2xl bg-[#C44A20]/12 text-[#C44A20] flex items-center justify-center shrink-0">
            <Brain className="w-6 h-6" aria-hidden="true" />
          </span>
          أسئلة تحدي للأذكياء
          <NewBadge featureId="challenge-plus" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">أصعب أسئلة عندك من موادك — اختياري، وبنقاط XP زيادة للي يجاوب صح.</p>

        {!data ? (
          <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" />
        ) : !data.unlocked ? (
          <div className="tactile-card rounded-3xl p-6 text-center space-y-3">
            <Lock className="w-10 h-10 mx-auto text-[#9A6B16]" aria-hidden="true" />
            <p className="font-extrabold text-[#1F242B]">التحدي بيفتح بعد الإتقان</p>
            <p className="text-sm font-bold text-[#5C6370]">أتقن 10 كلمات الأول (إنت متقن {data.masteredWords}) وبعدين تعالى هنا للأصعب.</p>
            <Link href="/weak-words" className="inline-flex items-center gap-1 rounded-2xl bg-[#146B5E] text-[#FFFDF9] px-4 py-2.5 font-extrabold min-h-[44px]">
              راجع كلماتك <ChevronLeft className="w-4 h-4" />
            </Link>
          </div>
        ) : data.questions.length === 0 ? (
          <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">لسه مفيش أسئلة اختيار من متعدد كفاية في موادك للتحدي.</div>
        ) : (
          <>
            {!result && (
              <BattleProvider
                total={data.questions.length}
                setKey={`challenge-plus:${data.questions.map((q) => q.id).join(",")}`}
                lastResult={lastBattle}
              />
            )}
            {data.questions.map((q, i) => {
              const r = result?.results.find((x) => x.id === q.id);
              return (
                <section key={q.id} className="tactile-card rounded-3xl p-4 space-y-3">
                  <p className="text-xs font-extrabold text-[#9A6B16]">{q.folderName} · صعوبة {q.difficulty}</p>
                  <p className="font-extrabold text-[#1F242B]">{i + 1}. {q.prompt}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt) => {
                      const selected = answers[q.id] === opt;
                      const liveOk = checked[q.id];
                      const cls = r
                        ? opt === r.correctAnswer
                          ? "border-[#146B5E] bg-[#146B5E]/10"
                          : selected
                            ? "border-[#C44A20] bg-[#C44A20]/10"
                            : "border-[#E4D9C8] bg-[#FFFDF9]"
                        : selected && liveOk !== undefined
                          ? liveOk
                            ? "border-[#146B5E] bg-[#146B5E]/15 text-[#146B5E]"
                            : "border-[#C93B3B] bg-[#C93B3B]/12 text-[#C93B3B]"
                          : selected
                            ? "border-[#2457A7] bg-[#2457A7]/10"
                            : "border-[#E4D9C8] bg-[#FFFDF9]";
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={!!result || answers[q.id] !== undefined}
                          onClick={() => {
                            if (answers[q.id] !== undefined) return;
                            setAnswers((p) => ({ ...p, [q.id]: opt }));
                            void fetch("/api/learn/challenge-plus", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "check", id: q.id, answer: opt }),
                            })
                              .then((res) => (res.ok ? res.json() : null))
                              .then((j) => {
                                if (!j?.ok) return;
                                const ok = Boolean(j.correct);
                                setChecked((c) => ({ ...c, [q.id]: ok }));
                                setLastBattle({ key: `cp:${q.id}`, correct: ok });
                              })
                              .catch(() => undefined);
                          }}
                          className={`text-start rounded-2xl border-2 px-4 py-3 font-bold text-[#1F242B] min-h-[48px] cursor-pointer disabled:cursor-default ${cls}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {r && !r.ok && r.explanation && <p className="text-sm font-bold text-[#5C6370]">{r.explanation}</p>}
                </section>
              );
            })}
            {result ? (
              <div className="tactile-card rounded-3xl p-5 text-center space-y-2">
                <Trophy className="w-10 h-10 mx-auto text-[#E6A817]" aria-hidden="true" />
                <p className="font-extrabold text-[#1F242B] text-lg">جاوبت {result.correct} من {result.total} صح{result.xp > 0 ? ` وخدت +${result.xp} XP` : ""}</p>
                <button type="button" onClick={() => { setResult(null); setAnswers({}); setChecked({}); setLastBattle(null); }} className="rounded-2xl bg-[#146B5E] text-[#FFFDF9] px-4 py-2.5 font-extrabold min-h-[44px] cursor-pointer">تحدي تاني</button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy || Object.keys(answers).length < data.questions.length}
                onClick={submit}
                className="rafiq-next-sticky w-full rounded-3xl bg-[#C44A20] text-[#FFFDF9] py-4 font-extrabold text-base min-h-[52px] disabled:opacity-50 cursor-pointer shadow-lg"
              >
                سلّم التحدي
              </button>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
