"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Home, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";

interface Lesson { id: string; name: string; kind: string }
interface Answer { steps: string[]; check: { question: string; answer: string; hint: string }; source: string }

function Inner() {
  const { activeChild } = useApp();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [folderId, setFolderId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [showCheck, setShowCheck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/learn/assistant", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      setEnabled(j.enabled); setLessons(j.lessons || []);
      const unit = (j.lessons || []).find((l: Lesson) => l.kind === "unit");
      setFolderId(unit?.id || j.lessons?.[0]?.id || "");
    }).catch(() => setEnabled(false));
  }, [activeChild?.id]);

  async function ask() {
    if (!folderId || !question.trim() || busy) return;
    setBusy(true); setError(""); setAnswer(null); setShowCheck(false);
    const res = await fetch("/api/learn/assistant", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderId, question }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError(j?.error || "حصلت مشكلة، جرّب تاني"); return; }
    setAnswer(j.answer);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <Bot className="w-10 h-10 text-[#146B5E] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">مساعد رفيق الذكي 🤖</h1>
        <p className="text-sm font-bold text-[#5C6370]">مش فاهم حتة في درسك؟ اختار الدرس واسأل، وأشرحها خطوة خطوة من ملخص درسك نفسه</p>
      </section>
      {enabled === false ? (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <div className="font-extrabold text-xl">المساعد مقفول من ولي الأمر</div>
          <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Home className="w-4 h-4" /> ارجع لمذاكرتي</Link>
        </section>
      ) : (
        <section className="tactile-card rounded-3xl p-5 space-y-4">
          <label className="block text-sm font-extrabold">الدرس
            <select value={folderId} onChange={(e) => setFolderId(e.target.value)} className="mt-1 w-full rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold bg-white min-h-[48px]">
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-extrabold">سؤالك
            <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={3} maxLength={500}
              placeholder="مثال: مش فاهم إزاي أجمع الكسور دي" className="mt-1 w-full rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold" />
          </label>
          <button type="button" onClick={ask} disabled={busy || !question.trim()}
            className="tactile-btn tactile-btn-teal w-full py-3 rounded-2xl font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50">
            <Send className="w-4 h-4" /> {busy ? "رفيق بيفكر…" : "اشرح لي"}
          </button>
          {error && <div className="text-sm font-extrabold text-red-700">{error}</div>}
          {answer && (
            <div className="space-y-3" data-testid="assistant-answer">
              <ol className="space-y-2">
                {answer.steps.map((s, i) => (
                  <li key={i} className="rounded-2xl bg-[#F2EADB]/70 p-3 font-bold text-[#1F242B]">
                    <span className="inline-flex w-6 h-6 rounded-full bg-[#146B5E] text-white items-center justify-center text-xs ml-2">{i + 1}</span>{s}
                  </li>
                ))}
              </ol>
              <div className="text-[11px] font-bold text-[#5C6370]">{answer.source === "ai" ? "الشرح من محتوى درسك" : "من ملخص درسك مباشرة"}</div>
              {answer.check.question && (
                <div className="rounded-2xl border-2 border-dashed border-[#E38B1F] p-4 space-y-2">
                  <div className="font-extrabold">سؤال تأكيدي ✏️</div>
                  <div className="font-bold">{answer.check.question}</div>
                  {answer.check.hint && <div className="text-xs font-bold text-[#5C6370]">تلميح: {answer.check.hint}</div>}
                  {answer.check.answer && (showCheck
                    ? <div className="font-extrabold text-[#146B5E]">الإجابة: {answer.check.answer}</div>
                    : <button type="button" onClick={() => setShowCheck(true)} className="text-sm font-extrabold text-[#2457A7] underline min-h-[44px]">شوف الإجابة بعد ما تجاوب</button>)}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
