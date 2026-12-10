"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Home, Mic, Send, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { WowHeader, useRafiqVoice, useSpeechRecognition, wowPost } from "@/components/WowShared";

interface Lesson { id: string; name: string; kind: string }
interface Turn { q: string; steps: string[]; check: { question: string; answer: string; hint: string }; source: string }

/**
 * «رفيق يذاكر معاك بصوتك»: the child asks by voice (browser speech
 * recognition, Arabic) and Rafiq answers out loud. Answers come from the
 * existing assistant — lesson content only, child-safety checked, logged for
 * the parent, and the parent can switch it off. Typing always works too.
 */
function Inner() {
  const { activeChild } = useApp();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [folderId, setFolderId] = useState("");
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showCheck, setShowCheck] = useState(false);
  const { supported, listening, listen } = useSpeechRecognition("ar-EG");
  const { speaking, speak, stop } = useRafiqVoice();

  useEffect(() => {
    fetch("/api/learn/assistant", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      setEnabled(j.enabled); setLessons(j.lessons || []);
      const unit = (j.lessons || []).find((l: Lesson) => l.kind === "unit");
      setFolderId(unit?.id || j.lessons?.[0]?.id || "");
    }).catch(() => setEnabled(false));
  }, [activeChild?.id]);

  async function ask(text: string, mode: "voice" | "text") {
    const q = text.trim();
    if (!folderId || !q || busy) return;
    setBusy(true); setError(""); setShowCheck(false);
    const lessonName = lessons.find((l) => l.id === folderId)?.name || "";
    void wowPost({ action: "voice-log", mode, lessonName, question: q });
    const res = await fetch("/api/learn/assistant", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderId, question: q }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError(j?.error || "حصلت مشكلة، جرّب تاني"); return; }
    const turn: Turn = { q, steps: j.answer.steps, check: j.answer.check, source: j.answer.source };
    setTurns((t) => [...t, turn]);
    setQuestion("");
    void speak(turn.steps.join(" "));
  }

  function askByVoice() {
    stop();
    listen(
      (text) => { setQuestion(text); void ask(text, "voice"); },
      () => setError("ما سمعتكش كويس — قرّب من المايك وجرّب تاني، أو اكتب سؤالك تحت")
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <WowHeader Icon={Mic} cls="bg-[#146B5E]/12 text-[#146B5E]" featureId="voice-buddy"
        title="رفيق يذاكر معاك بصوتك"
        sub="اسأل رفيق بصوتك عن درسك، وهيرد عليك بصوته ويشرح خطوة خطوة من درسك نفسه بس" />
      {enabled === false ? (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <div className="font-extrabold text-xl">رفيق الصوتي مقفول من ولي الأمر</div>
          <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Home className="w-4 h-4" aria-hidden="true" /> ارجع لمذاكرتي
          </Link>
        </section>
      ) : (
        <section className="tactile-card rounded-3xl p-5 space-y-4">
          <label className="block text-sm font-extrabold">الدرس اللي بتذاكره
            <select value={folderId} onChange={(e) => setFolderId(e.target.value)}
              className="mt-1 w-full rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold bg-white min-h-[48px]">
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>

          {supported ? (
            <button type="button" onClick={askByVoice} disabled={busy || listening}
              data-testid="voice-buddy-mic"
              className={`w-full py-5 rounded-3xl font-extrabold text-lg inline-flex items-center justify-center gap-3 min-h-[64px] disabled:opacity-60 ${listening ? "bg-[#C44A20] text-white" : "tactile-btn tactile-btn-teal"}`}>
              <Mic className="w-7 h-7" aria-hidden="true" />
              {listening ? "بسمعك… اتكلم دلوقتي" : busy ? "رفيق بيفكر…" : "اضغط واسأل بصوتك"}
            </button>
          ) : (
            <div className="rounded-2xl bg-[#FFF1D6] border border-[#E38B1F]/45 p-4 text-sm font-extrabold text-[#8A4B00]">
              التعرف الصوتي مش متاح في المتصفح ده — اكتب سؤالك تحت ورفيق هيرد عليك بصوته برضه.
            </div>
          )}

          <div className="flex gap-2">
            <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500}
              onKeyDown={(e) => { if (e.key === "Enter") void ask(question, "text"); }}
              placeholder="أو اكتب سؤالك هنا… مثال: مش فاهم إزاي أجمع الكسور"
              className="flex-1 min-w-0 rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold min-h-[48px]" />
            <button type="button" onClick={() => void ask(question, "text")} disabled={busy || !question.trim()}
              className="tactile-btn tactile-btn-teal px-5 rounded-2xl font-extrabold inline-flex items-center gap-2 disabled:opacity-50">
              <Send className="w-4 h-4" aria-hidden="true" /> اسأل
            </button>
          </div>
          {error && <div className="text-sm font-extrabold text-red-700">{error}</div>}

          <div className="space-y-4" data-testid="voice-buddy-turns">
            {turns.map((t, i) => (
              <div key={i} className="space-y-2">
                <div className="rounded-2xl bg-[#2457A7]/10 p-3 font-extrabold text-[#2457A7]">إنت: {t.q}</div>
                <ol className="space-y-2">
                  {t.steps.map((s, k) => (
                    <li key={k} className="rounded-2xl bg-[#F2EADB]/70 p-3 font-bold text-[#1F242B]">
                      <span className="inline-flex w-6 h-6 rounded-full bg-[#146B5E] text-white items-center justify-center text-xs ml-2">{k + 1}</span>{s}
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => (speaking ? stop() : void speak(t.steps.join(" ")))}
                    className="text-sm font-extrabold text-[#146B5E] underline inline-flex items-center gap-1 min-h-[44px]">
                    <Volume2 className="w-4 h-4" aria-hidden="true" /> {speaking ? "وقف الصوت" : "اسمع الشرح تاني"}
                  </button>
                  <span className="text-[11px] font-bold text-[#5C6370]">
                    {t.source === "ai" ? "الشرح من محتوى درسك" : "من ملخص درسك مباشرة"}
                  </span>
                </div>
                {i === turns.length - 1 && t.check.question && (
                  <div className="rounded-2xl border-2 border-dashed border-[#E38B1F] p-4 space-y-2">
                    <div className="font-extrabold">سؤال تأكيدي من رفيق</div>
                    <div className="font-bold">{t.check.question}</div>
                    {t.check.hint && <div className="text-xs font-bold text-[#5C6370]">تلميح: {t.check.hint}</div>}
                    {t.check.answer && (showCheck
                      ? <div className="font-extrabold text-[#146B5E]">الإجابة: {t.check.answer}</div>
                      : <button type="button" onClick={() => setShowCheck(true)} className="text-sm font-extrabold text-[#2457A7] underline min-h-[44px]">شوف الإجابة بعد ما تجاوب</button>)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="text-[11px] font-bold text-[#5C6370]">
            رفيق بيجاوب من درسك بس، وولي الأمر يقدر يشوف أسئلتك ويقفل الميزة من لوحته.
          </p>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
