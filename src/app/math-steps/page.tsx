"use client";
import React, { useRef, useState } from "react";
import { Calculator, Camera, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MATH_SUPPORTED, checkMathStep, type MathSolution } from "@/lib/next-ten-core";

function Inner() {
  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState<MathSolution | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function solve(text: string, photoBase64?: string, mimeType?: string) {
    setBusy(true); setError(""); setSolution(null); setStepIdx(0); setFeedback(""); setAnswer("");
    const res = await fetch("/api/learn/math-steps", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ problem: text, photoBase64, mimeType }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError(j?.error || "حصلت مشكلة"); return; }
    if (j.problem) setProblem(j.problem);
    if (!j.result?.supported) { setError(j.result?.reason || "النوع ده مش مدعوم لسه"); return; }
    setSolution(j.result);
  }
  function onPhoto(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result || "").split(",")[1] || "";
      void solve("", data, file.type || "image/jpeg");
    };
    reader.readAsDataURL(file);
  }
  const step = solution?.steps[stepIdx];
  const finished = !!solution && stepIdx >= solution.steps.length;
  function check() {
    if (!step) return;
    if (checkMathStep(step.expected, answer)) {
      setFeedback(`صح! ${step.reveal} ✅`); setAnswer("");
      const next = stepIdx + 1; setStepIdx(next);
      if (solution && next >= solution.steps.length)
        fetch("/api/learn/math-steps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ solved: true }) }).catch(() => {});
    } else setFeedback(`مش دي… تلميح: ${step.hint}`);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <Calculator className="w-10 h-10 text-[#2457A7] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">حل الرياضيات خطوة خطوة 🧮</h1>
        <p className="text-sm font-bold text-[#5C6370]">مش هديك الإجابة جاهزة — هنمشي مرحلة مرحلة وإنت تحل كل خطوة</p>
      </section>
      <section className="tactile-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {["٣ × (٤ + ٥)", "15% من 200", "2س + 3 = 11", "مساحة مستطيل 5 في 4", "متوسط 4 و 6 و 8"].map((ex) => (
            <button key={ex} type="button" onClick={() => { setProblem(ex); void solve(ex); }}
              className="px-3 py-2 rounded-xl bg-[#F2EADB] font-extrabold text-sm min-h-[44px]">{ex}</button>
          ))}
        </div>
        <input value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="اكتب المسألة هنا"
          className="w-full rounded-2xl border-2 border-[#E4D9C8] p-3.5 font-extrabold text-lg" />
        <div className="flex gap-3">
          <button type="button" disabled={busy || !problem.trim()} onClick={() => void solve(problem)}
            className="tactile-btn tactile-btn-teal flex-1 py-3 rounded-2xl font-extrabold disabled:opacity-50">{busy ? "بفكر…" : "ابدأ الحل"}</button>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
            className="px-4 py-3 rounded-2xl font-extrabold border-2 border-[#E4D9C8] bg-white inline-flex items-center gap-2 min-h-[48px]">
            <Camera className="w-5 h-5" /> صورة
          </button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ""; }} />
        </div>
        <details className="text-sm font-bold text-[#5C6370]">
          <summary className="cursor-pointer font-extrabold min-h-[44px] flex items-center">إيه الأنواع المدعومة؟</summary>
          <ul className="list-disc pr-5 space-y-1">{MATH_SUPPORTED.map((s) => <li key={s}>{s}</li>)}</ul>
          <p className="mt-2">الصورة بتتقرأ عشان نطلع نص المسألة بس ومش بتتخزن. المسائل الكلامية الطويلة والهندسة المعقدة لسه مش مدعومة.</p>
        </details>
        {error && <div className="rounded-2xl bg-[#FFF1D6] border border-[#E38B1F]/45 p-4 font-bold text-[#8A4B00]">{error}</div>}
        {solution && !finished && step && (
          <div className="space-y-3" data-testid="math-step">
            <div className="text-xs font-extrabold text-[#5C6370]">خطوة {stepIdx + 1} من {solution.steps.length} — {solution.title}</div>
            <div className="rounded-2xl bg-[#F2EADB]/70 p-4 font-extrabold text-lg">{step.prompt}</div>
            <div className="flex gap-2">
              <input value={answer} onChange={(e) => setAnswer(e.target.value)} inputMode="decimal" placeholder="إجابتك"
                onKeyDown={(e) => e.key === "Enter" && check()}
                className="flex-1 rounded-2xl border-2 border-[#E4D9C8] p-3 font-extrabold text-lg" />
              <button type="button" onClick={check} className="tactile-btn tactile-btn-teal px-5 rounded-2xl font-extrabold">اتأكد</button>
              <button type="button" onClick={() => setFeedback(`الحل: ${step.reveal}`)}
                className="px-4 rounded-2xl font-extrabold border-2 border-[#E4D9C8] bg-white min-h-[48px]">ورّيني</button>
            </div>
          </div>
        )}
        {feedback && <div className="font-extrabold text-[#146B5E]">{feedback}</div>}
        {finished && solution && (
          <div className="rounded-2xl bg-[#146B5E]/10 p-5 text-center space-y-1" data-testid="math-done">
            <CheckCircle2 className="w-8 h-8 text-[#146B5E] mx-auto" />
            <div className="font-extrabold text-xl">برافو! خلصتها بنفسك 🎉</div>
            <div className="font-bold">الإجابة النهائية: {solution.finalAnswer}</div>
          </div>
        )}
      </section>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
