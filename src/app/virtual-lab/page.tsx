"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, CircuitBoard, FlaskConical, Leaf, Mountain, Play, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion, Feedback, WowHeader, wowGet, wowPost } from "@/components/WowShared";
import type { ScienceLabSummary } from "@/lib/science-lab";
import type { FolderWithStats } from "@/lib/types";

interface Experiment {
  id: string; title: string; goal: string; steps: string[]; observe: string; safety: string;
  pre: { prompt: string; options: string[] }; post: { prompt: string; options: string[] };
  preCorrect: boolean | null; postCorrect: boolean | null; completed: boolean;
}
const ICONS: Record<string, typeof Mountain> = { volcano: Mountain, circuit: CircuitBoard, plant: Leaf };
const COLORS: Record<string, string> = {
  volcano: "bg-[#C44A20]/12 text-[#C44A20]", circuit: "bg-[#E6A817]/15 text-[#9A6B16]", plant: "bg-[#146B5E]/12 text-[#146B5E]",
};

/** Animated SVG scene per experiment — drawn, consistent with the app icons. */
function LabScene({ id, running }: { id: string; running: boolean }) {
  if (id === "volcano") {
    return (
      <svg viewBox="0 0 200 120" className="w-full max-w-xs mx-auto" role="img" aria-label="بركان بيفيض">
        <path d="M40 110 L85 35 L115 35 L160 110 Z" fill="#8A6D4F" />
        <path d="M85 35 L100 70 L115 35 Z" fill="#6E563E" />
        <ellipse cx="100" cy="35" rx="16" ry="5" fill="#C44A20" />
        {running && (
          <>
            <path d="M92 35 Q88 70 80 95" stroke="#E4572E" strokeWidth="7" fill="none" strokeLinecap="round" className="animate-pulse" />
            <path d="M108 35 Q114 65 122 90" stroke="#E4572E" strokeWidth="6" fill="none" strokeLinecap="round" className="animate-pulse" />
            <circle cx="92" cy="18" r="5" fill="#F2A03D" className="animate-bounce" />
            <circle cx="108" cy="12" r="4" fill="#C44A20" className="animate-bounce" />
            <circle cx="100" cy="22" r="3.5" fill="#E6A817" className="animate-bounce" />
          </>
        )}
      </svg>
    );
  }
  if (id === "circuit") {
    return (
      <svg viewBox="0 0 200 120" className="w-full max-w-xs mx-auto" role="img" aria-label="دائرة كهربا ولمبة">
        <rect x="25" y="45" width="34" height="30" rx="5" fill="#2457A7" />
        <rect x="56" y="54" width="6" height="12" fill="#1F242B" />
        <path d="M42 45 V25 H140" stroke="#1F242B" strokeWidth="3.5" fill="none" />
        <path d="M42 75 V95 H140" stroke="#1F242B" strokeWidth="3.5" fill="none" />
        <circle cx="155" cy="60" r="17" fill={running ? "#FFD94D" : "#E4D9C8"} stroke="#9A6B16" strokeWidth="3" className={running ? "animate-pulse" : ""} />
        <path d="M140 25 V45 M140 75 V95" stroke="#1F242B" strokeWidth="3.5" />
        {running && (
          <>
            <path d="M155 30 V18 M180 42 L190 34 M180 78 L190 86 M155 90 V102" stroke="#E6A817" strokeWidth="4" strokeLinecap="round" />
          </>
        )}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 200 120" className="w-full max-w-xs mx-auto" role="img" aria-label="نبتة بتكبر">
      <path d="M70 78 H130 L122 112 H78 Z" fill="#B85C38" />
      <rect x="66" y="70" width="68" height="10" rx="3" fill="#9A4A2C" />
      <path d="M100 70 V38" stroke="#146B5E" strokeWidth="5" strokeLinecap="round" />
      <path d="M100 52 Q78 50 72 30 Q96 30 100 52" fill="#2E9E7B" className={running ? "animate-pulse" : ""} />
      <path d="M100 42 Q122 40 128 20 Q104 20 100 42" fill="#146B5E" className={running ? "animate-pulse" : ""} />
      <circle cx="168" cy="24" r="13" fill="#FFD94D" />
      {running && <path d="M45 30 q4 10 0 16 M58 26 q4 10 0 16" stroke="#2457A7" strokeWidth="3.5" fill="none" strokeLinecap="round" className="animate-bounce" />}
    </svg>
  );
}

/** «معمل تجارب افتراضي»: safe interactive science experiments (volcano,
 *  circuit, plant growth) with a prediction question before and a check
 *  question after. Complements the existing per-lesson science lab. */
function Inner() {
  const { activeChild } = useApp();
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [curriculumLabs, setCurriculumLabs] = useState<ScienceLabSummary[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [phase, setPhase] = useState<"pre" | "run" | "post" | "done">("pre");
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<{ correct: boolean; correct_answer?: string } | null>(null);
  const [error, setError] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let active = true;
    void wowGet("virtual-lab").then((j) => {
      if (!active) return;
      setExperiments(j?.experiments || []);
      if (j?.experiments?.[0]) setActiveId(j.experiments[0].id);
    });
    const q = activeChild?.id ? `?childId=${encodeURIComponent(activeChild.id)}` : "";
    void fetch(`/api/folders${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.folders)) return;
        const sci = (data.folders as FolderWithStats[]).find(
          (f) => f.kind === "subject" && f.subject_type === "science" && !f.hidden && !f.archived
        );
        if (!sci) {
          setCurriculumLabs([]);
          return;
        }
        return fetch(`/api/science-lab?folderId=${encodeURIComponent(sci.id)}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            if (active && Array.isArray(j?.labs)) setCurriculumLabs(j.labs as ScienceLabSummary[]);
          });
      })
      .catch(() => {});
    return () => {
      active = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeChild?.id]);

  const exp = experiments.find((e) => e.id === activeId);

  function pick(id: string) {
    setActiveId(id); setPhase("pre"); setStep(0); setRunning(false); setFeedback(null); setError("");
    if (timerRef.current) clearInterval(timerRef.current);
  }
  async function answer(which: "pre" | "post", opt: string) {
    if (!exp) return;
    const { ok, json } = await wowPost({ action: "virtual-lab-answer", experimentId: exp.id, phase: which, answer: opt });
    if (!ok) { setError(json?.error || "حصلت مشكلة"); return; }
    setFeedback(json);
    if (json.experiments) setExperiments(json.experiments);
    if (which === "pre") setPhase("run");
    else setPhase("done");
  }
  function run() {
    if (!exp) return;
    setRunning(true); setStep(0);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setStep((s) => {
        if (s + 1 >= exp.steps.length) {
          if (timerRef.current) clearInterval(timerRef.current);
          setTimeout(() => setPhase("post"), 1200);
          return s;
        }
        return s + 1;
      });
    }, 1600);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <WowHeader Icon={FlaskConical} cls="bg-[#146B5E]/12 text-[#146B5E]" featureId="virtual-lab"
        title="معمل تجارب افتراضي"
        sub="تجارب علوم آمنة: توقّع الأول، شغّل التجربة، وبعدين جاوب سؤال التأكيد" />
      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700">{error}</div>}

      <div className="grid grid-cols-3 gap-2.5" role="tablist" aria-label="التجارب">
        {experiments.map((e) => {
          const Icon = ICONS[e.id] || FlaskConical;
          return (
            <button key={e.id} type="button" role="tab" aria-selected={e.id === activeId} onClick={() => pick(e.id)}
              className={`rounded-3xl border-2 p-3.5 flex flex-col items-center gap-1.5 font-extrabold text-sm min-h-[84px] ${e.id === activeId ? "border-[#146B5E] bg-[#146B5E]/8" : "border-[#E4D9C8] bg-white"}`}>
              <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${COLORS[e.id] || ""}`}>
                <Icon className="w-5 h-5" aria-hidden="true" />
              </span>
              {e.title}
              {e.completed && <span className="text-[11px] text-[#146B5E]">خلصتها ✅</span>}
            </button>
          );
        })}
      </div>

      {exp && (
        <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid="virtual-lab-exp">
          <div>
            <h2 className="font-extrabold text-xl">{exp.title}</h2>
            <p className="font-bold text-[#5C6370]">{exp.goal}</p>
          </div>
          <LabScene id={exp.id} running={running || phase === "post" || phase === "done"} />
          <div className="rounded-2xl bg-[#FFF1D6] border border-[#E38B1F]/40 p-3.5 text-sm font-bold text-[#8A4B00] flex gap-2">
            <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" /> {exp.safety}
          </div>
          {feedback && <Feedback correct={feedback.correct} correctAnswer={feedback.correct_answer} />}

          {phase === "pre" && (
            <div className="space-y-3">
              <div className="font-extrabold text-[#2457A7]">قبل التجربة: توقّعك إيه؟</div>
              <ChoiceQuestion prompt={exp.pre.prompt} options={exp.pre.options} onAnswer={(o) => void answer("pre", o)} />
            </div>
          )}
          {phase === "run" && (
            <div className="space-y-3">
              <ol className="space-y-2">
                {exp.steps.map((s, i) => (
                  <li key={i} className={`rounded-2xl p-3.5 font-bold transition-all ${running && i <= step ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-[#F2EADB]/60 text-[#5C6370]"}`}>
                    <span className="inline-flex w-6 h-6 rounded-full bg-[#146B5E] text-white items-center justify-center text-xs ml-2">{i + 1}</span>{s}
                  </li>
                ))}
              </ol>
              {!running && (
                <button type="button" onClick={run} data-testid="virtual-lab-run"
                  className="tactile-btn tactile-btn-teal w-full py-4 rounded-2xl font-extrabold text-lg inline-flex items-center justify-center gap-2">
                  <Play className="w-5 h-5" aria-hidden="true" /> شغّل التجربة
                </button>
              )}
            </div>
          )}
          {(phase === "post" || phase === "done") && (
            <div className="rounded-2xl bg-[#146B5E]/10 p-4 font-bold text-[#146B5E]">
              <span className="font-extrabold">لاحظنا إيه؟ </span>{exp.observe}
            </div>
          )}
          {phase === "post" && (
            <div className="space-y-3">
              <div className="font-extrabold text-[#2457A7]">بعد التجربة: اتعلمت إيه؟</div>
              <ChoiceQuestion prompt={exp.post.prompt} options={exp.post.options} onAnswer={(o) => void answer("post", o)} />
            </div>
          )}
          {phase === "done" && (
            <div className="text-center font-extrabold text-lg text-[#146B5E]">أحسنت يا عالم صغير! جرّب تجربة تانية من فوق 🔬</div>
          )}
          <p className="text-xs font-bold text-[#5C6370]">
            عندك مختبر علوم خاص بدروسك كمان في <Link href="/" className="text-[#2457A7] underline">موادي</Link> جنب كل درس علوم.
          </p>
        </section>
      )}

      {curriculumLabs.length > 0 && (
        <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid="curriculum-labs-bridge">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-extrabold text-base sm:text-lg text-[#1F242B]">
                تجارب منهج العلوم التفاعلية (بالسحب والإفلات)
              </h2>
              <p className="text-xs font-bold text-[#5C6370]">
                تجارب كل درس في كتاب العلوم — اسحب الأدوات وجرّب التفاعل بنفسك
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#146B5E]/10 text-[#146B5E] text-xs font-extrabold">
              {curriculumLabs.filter((l) => l.progress?.completed).length} / {curriculumLabs.length} مكتملة
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {curriculumLabs.map((l) => {
              const done = Boolean(l.progress?.completed);
              return (
                <Link
                  key={l.id}
                  href={`/lab/${l.id}`}
                  className="p-3.5 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] hover:border-[#146B5E] transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    {l.chapter_name && (
                      <div className="text-[11px] font-bold text-[#5C6370] truncate">{l.chapter_name}</div>
                    )}
                    <div className="text-xs sm:text-sm font-extrabold text-[#1F242B] truncate">{l.title}</div>
                  </div>
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-[#146B5E]" aria-label="مكتملة" />
                  ) : (
                    <ArrowLeft className="w-4 h-4 shrink-0 text-[#2457A7]" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
