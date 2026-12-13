"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, ChevronRight, Clock3, LibraryBig, Sparkles, Square, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { NewBadge } from "@/components/NewBadge";
import { BattleProvider } from "@/components/learn/BattleArena";
import { registerBackHandler } from "@/lib/back-nav";
import { speakStorySequence, stopSpeaking } from "@/lib/tts";

interface StoryView {
  id: string;
  lang: "ar" | "en";
  title: string;
  level: number;
  minutes: number;
  teaser: string;
  paragraphs: string[];
  questions: Array<{ prompt: string; options: string[] }>;
  words: Array<{ word: string; meaning: string }>;
}

/** مكتبة قصص قصيرة بالعربي والإنجليزي: قراءة ممتعة بأسئلة فهم. */
export default function StoriesPage() {
  const [stories, setStories] = useState<StoryView[]>([]);
  const [readToday, setReadToday] = useState<string[]>([]);
  const [lang, setLang] = useState<"all" | "ar" | "en">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [result, setResult] = useState<{ correct: number; total: number; xp: number; alreadyToday: boolean } | null>(null);
  const [reading, setReading] = useState(false);
  const [activePara, setActivePara] = useState<number | null>(null);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const stopReadRef = useRef(false);

  const stopReading = () => {
    stopReadRef.current = true;
    stopSpeaking();
    setReading(false);
    setActivePara(null);
  };

  useEffect(() => {
    fetch("/api/learn/stories", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setStories(d.stories || []); setReadToday(d.readToday || []); } })
      .catch(() => undefined);
  }, []);

  // قصة مفتوحة = خطوة داخلية: أول ضغطة «رجوع» تقفلها وترجع لقائمة
  // القصص، والضغطة اللي بعدها ترجع خطوة في تاريخ التنقل.
  useEffect(() => {
    if (!openId) {
      stopReadRef.current = true;
      stopSpeaking();
      setReading(false);
      setActivePara(null);
      return;
    }
    window.scrollTo({ top: 0 });
    return registerBackHandler(() => {
      stopReadRef.current = true;
      stopSpeaking();
      setReading(false);
      setActivePara(null);
      setOpenId(null);
      return true;
    });
  }, [openId]);

  useEffect(() => () => {
    stopReadRef.current = true;
    stopSpeaking();
  }, []);

  const visible = useMemo(() => stories.filter((s) => lang === "all" || s.lang === lang), [stories, lang]);
  const open = stories.find((s) => s.id === openId) || null;

  const submit = async () => {
    if (!open) return;
    const res = await fetch("/api/learn/stories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storyId: open.id, answers: open.questions.map((_, i) => answers[i] ?? -1) }),
    }).catch(() => null);
    if (res?.ok) {
      setResult(await res.json());
      setReadToday((p) => [...new Set([...p, open.id])]);
    }
  };

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-4 pb-8">
        <h1 className="text-2xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
          <span className="w-11 h-11 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
            <LibraryBig className="w-6 h-6" aria-hidden="true" />
          </span>
          مكتبة القصص
          <NewBadge featureId="stories" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">قصص قصيرة بالعربي والإنجليزي، اقرأ براحتك وجاوب أسئلة الفهم وخد XP.</p>

        {!open ? (
          <>
            <div className="flex gap-2" role="tablist" aria-label="لغة القصص">
              {([["all", "الكل"], ["ar", "عربي"], ["en", "English"]] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLang(key)}
                  className={`rounded-2xl px-4 py-2.5 font-extrabold text-sm min-h-[44px] cursor-pointer ${lang === key ? "bg-[#1F242B] text-[#FFFDF9]" : "bg-[#F2EADB] text-[#1F242B]"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {visible.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { setOpenId(s.id); setAnswers({}); setChecked({}); setResult(null); setLastBattle(null); }}
                  className="tactile-card tactile-card-interactive rounded-3xl p-4 text-start space-y-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-[#146B5E] shrink-0" aria-hidden="true" />
                    <span className="font-extrabold text-[#1F242B] min-w-0 [overflow-wrap:anywhere]" dir={s.lang === "en" ? "ltr" : "rtl"}>{s.title}</span>
                    {readToday.includes(s.id) && <CheckCircle2 className="w-5 h-5 text-[#146B5E] shrink-0" aria-label="قريتها النهارده" />}
                  </span>
                  <span className="block text-sm font-bold text-[#5C6370]">{s.teaser}</span>
                  <span className="flex items-center gap-3 text-xs font-extrabold text-[#9A6B16]">
                    <span>{s.lang === "ar" ? "عربي" : "English"}</span>
                    <span>مستوى {s.level}</span>
                    <span className="inline-flex items-center gap-1"><Clock3 className="w-3.5 h-3.5" /> {s.minutes} دقايق</span>
                  </span>
                </button>
              ))}
              {visible.length === 0 && <div className="h-32 rounded-3xl bg-[#F2EADB]/70 animate-pulse sm:col-span-2" />}
            </div>
          </>
        ) : (
          <article className="space-y-4">
            <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-[#1F242B]" dir={open.lang === "en" ? "ltr" : "rtl"}>{open.title}</h2>
                <button
                  type="button"
                  onClick={async () => {
                    if (reading) {
                      stopReading();
                      return;
                    }
                    stopReadRef.current = false;
                    setReading(true);
                    await speakStorySequence(open.paragraphs, {
                      kind: "story",
                      lang: open.lang,
                      onParagraphChange: setActivePara,
                      isCancelled: () => stopReadRef.current,
                    });
                    setActivePara(null);
                    setReading(false);
                  }}
                  className="tactile-btn tactile-btn-soft px-3.5 py-2 min-h-[44px] rounded-xl text-xs sm:text-sm font-extrabold text-[#146B5E] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {reading ? <Square className="w-4 h-4 text-[#C44A20]" /> : <Volume2 className="w-4 h-4" />}
                  <span>{reading ? "وقف القراءة" : "اسمع القصة كاملة"}</span>
                </button>
              </div>
              <div dir={open.lang === "en" ? "ltr" : "rtl"} className={open.lang === "en" ? "text-left" : ""}>
                {open.paragraphs.map((p, i) => (
                  <p
                    key={i}
                    className={`text-base sm:text-lg font-bold leading-loose text-[#1F242B] mb-3 rounded-2xl px-2.5 py-1 transition-colors ${
                      reading && activePara === i ? "bg-[#146B5E]/12" : ""
                    }`}
                  >
                    {p}
                  </p>
                ))}
              </div>
              <div className="rounded-2xl bg-[#F2EADB]/70 p-4">
                <p className="font-extrabold text-[#1F242B] text-sm flex items-center gap-2"><Sparkles className="w-4 h-4 text-[#9A6B16]" /> كلمات تفتكرها</p>
                <ul className="mt-2 space-y-1 text-sm font-bold text-[#5C6370]">
                  {open.words.map((w) => <li key={w.word}><span className="text-[#1F242B]">{w.word}</span> — {w.meaning}</li>)}
                </ul>
              </div>
            </div>

            <section className="tactile-card rounded-3xl p-5 space-y-5">
              <BattleProvider total={open.questions.length} setKey={`story:${open.id}`} lastResult={lastBattle} />
              <h3 className="font-extrabold text-[#1F242B]">أسئلة فهم</h3>
              {open.questions.map((q, qi) => (
                <div key={qi} className="space-y-2">
                  <p className="font-extrabold text-[#1F242B]" dir={open.lang === "en" ? "ltr" : "rtl"}>{qi + 1}. {q.prompt}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, oi) => {
                      const picked = answers[qi] === oi;
                      const okState = checked[qi];
                      const cls =
                        picked && okState !== undefined
                          ? okState
                            ? "border-[#146B5E] bg-[#146B5E]/15 text-[#146B5E]"
                            : "border-[#C93B3B] bg-[#C93B3B]/12 text-[#C93B3B]"
                          : picked
                            ? "border-[#146B5E] bg-[#146B5E]/10"
                            : "border-[#E4D9C8] bg-[#FFFDF9]";
                      return (
                      <button
                        key={opt}
                        type="button"
                        disabled={!!result || answers[qi] !== undefined}
                        onClick={() => {
                          if (answers[qi] !== undefined) return;
                          setAnswers((p) => ({ ...p, [qi]: oi }));
                          void fetch("/api/learn/stories", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "check",
                              storyId: open.id,
                              questionIndex: qi,
                              answerIndex: oi,
                            }),
                          })
                            .then((r) => (r.ok ? r.json() : null))
                            .then((j) => {
                              if (!j?.ok) return;
                              const ok = Boolean(j.correct);
                              setChecked((c) => ({ ...c, [qi]: ok }));
                              setLastBattle({ key: `st:${open.id}:${qi}`, correct: ok });
                            })
                            .catch(() => undefined);
                        }}
                        dir={open.lang === "en" ? "ltr" : "rtl"}
                        className={`text-start rounded-2xl border-2 px-4 py-3 font-bold text-[#1F242B] min-h-[48px] cursor-pointer disabled:cursor-default ${cls}`}
                      >
                        {opt}
                      </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {result ? (
                <div className="space-y-3">
                  <p className="text-center font-extrabold text-[#146B5E]">
                    جاوبت {result.correct} من {result.total} صح
                    {result.xp > 0 ? ` وخدت +${result.xp} XP` : result.alreadyToday ? " — نقاط النهارده اتاخدت قبل كده" : ""}
                  </p>
                  <button
                    type="button"
                    onClick={() => setOpenId(null)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-3xl bg-[#FFFDF9] border-2 border-[#E4D9C8] py-4 font-extrabold text-[#1F242B] min-h-[52px] cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> رجوع للقصص
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={Object.keys(answers).length < open.questions.length}
                  onClick={submit}
                  className="w-full rounded-3xl bg-[#146B5E] text-[#FFFDF9] py-4 font-extrabold min-h-[52px] disabled:opacity-50 cursor-pointer"
                >
                  خلصت القراءة
                </button>
              )}
            </section>
          </article>
        )}
      </div>
    </AppShell>
  );
}
