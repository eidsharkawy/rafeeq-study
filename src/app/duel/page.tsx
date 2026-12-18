"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Swords, BookOpen, KeyRound, Play, Plus, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { BattleProvider } from "@/components/learn/BattleArena";

interface Room {
  code: string; subjectName: string; status: string; iAmHost: boolean; iJoined: boolean;
  host: { name: string; result: { score: number; total: number; seconds: number } | null };
  guest: { name: string; result: { score: number; total: number; seconds: number } | null } | null;
  myResult: { score: number; total: number; seconds: number } | null;
  questions: Array<{ prompt: string; options: string[]; correct?: string }>;
  winnerName: string | null;
}

/** Current time at the moment an event happens (kept out of render). */
function nowMs(): number {
  return Date.now();
}

function Inner() {
  const { activeChild } = useApp();
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; questions: number }>>([]);
  const [room, setRoom] = useState<Room | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [answers, setAnswers] = useState<string[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const startRef = useRef(0);

  useEffect(() => {
    fetch("/api/learn/duel", { cache: "no-store" }).then((r) => r.json()).then((j) => setSubjects(j.subjects || [])).catch(() => {});
  }, [activeChild?.id]);

  const refresh = useCallback(async (code: string) => {
    const res = await fetch(`/api/learn/duel?code=${encodeURIComponent(code)}`, { cache: "no-store" }).catch(() => null);
    if (res?.ok) setRoom((await res.json()).room);
  }, []);
  useEffect(() => {
    if (!room || room.status === "done" || playing) return;
    const t = setInterval(() => void refresh(room.code), 4000);
    return () => clearInterval(t);
  }, [room, playing, refresh]);

  async function post(body: Record<string, unknown>) {
    setError("");
    const res = await fetch("/api/learn/duel", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setError(j?.error || "حصلت مشكلة"); return null; }
    setRoom(j.room); return j.room as Room;
  }
  function startPlay() { setPlaying(true); setQIdx(0); setAnswers([]); setLastBattle(null); startRef.current = Date.now(); }
  async function answer(opt: string) {
    if (!room) return;
    const code = room.code;
    const index = qIdx;
    const next = [...answers, opt];
    setAnswers(next);
    if (qIdx + 1 < room.questions.length) {
      setQIdx(qIdx + 1);
      void fetch("/api/learn/duel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", code, index, answer: opt }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.ok) setLastBattle({ key: `duel:${code}:${index}`, correct: Boolean(j.correct) });
        })
        .catch(() => undefined);
      return;
    }
    setPlaying(false);
    await post({ action: "submit", code: room.code, answers: next, seconds: Math.round((nowMs() - startRef.current) / 1000) });
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <Swords className="w-10 h-10 text-[#7A4FB5] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">تحدي أخ مباشر</h1>
        <p className="text-sm font-bold text-[#5C6370]">اعمل غرفة على مادة وادّي الكود لأخوك، أو ادخل بكود جالك. نفس الأسئلة، والنتيجة فورية</p>
      </section>
      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700">{error}</div>}
      {!room && (
        <>
          <section className="tactile-card rounded-3xl p-5 space-y-3">
            <h2 className="font-extrabold flex items-center gap-2"><Plus className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> اعمل تحدي جديد على:</h2>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => (
                <button key={s.id} type="button" onClick={() => void post({ action: "create", subjectId: s.id })}
                  className="px-4 py-3 rounded-2xl bg-[#7A4FB5] text-white font-extrabold min-h-[48px] inline-flex items-center gap-2"><BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" /> {s.name} ({s.questions} سؤال)</button>
              ))}
              {!subjects.length && <div className="font-bold text-[#5C6370]">مفيش مادة فيها 5 أسئلة اختيار من متعدد لسه</div>}
            </div>
          </section>
          <section className="tactile-card rounded-3xl p-5 space-y-3">
            <h2 className="font-extrabold flex items-center gap-2"><KeyRound className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> معاك كود؟ ادخل بيه:</h2>
            <div className="flex gap-2">
              <input dir="ltr" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} maxLength={6}
                placeholder="ABC123" className="flex-1 min-w-0 rounded-2xl border-2 border-[#E4D9C8] p-3 font-extrabold text-center text-xl tracking-widest" />
              <button type="button" onClick={() => void post({ action: "join", code: joinCode })}
                className="tactile-btn tactile-btn-teal px-5 rounded-2xl font-extrabold inline-flex items-center gap-2"><KeyRound className="w-4 h-4" aria-hidden="true" /> ادخل</button>
            </div>
          </section>
        </>
      )}
      {room && !playing && (
        <section className="tactile-card rounded-3xl p-6 text-center space-y-4" data-testid="duel-room">
          <div className="font-extrabold text-lg">{room.subjectName} — {room.questions.length} أسئلة</div>
          <div dir="ltr" className="text-4xl font-extrabold tracking-[0.3em] text-[#7A4FB5]">{room.code}</div>
          <div className="text-sm font-bold text-[#5C6370]">ادّي الكود ده لأخوك عشان يدخل من حسابه</div>
          <div className="grid grid-cols-2 gap-3 font-extrabold">
            <div className="rounded-2xl bg-[#F2EADB]/70 p-4">{room.host.name}<div className="text-sm">{room.host.result ? `${room.host.result.score}/${room.host.result.total} في ${room.host.result.seconds}ث` : "لسه ما لعبش"}</div></div>
            <div className="rounded-2xl bg-[#F2EADB]/70 p-4">{room.guest?.name || "مستني أخوك…" }<div className="text-sm">{room.guest?.result ? `${room.guest.result.score}/${room.guest.result.total} في ${room.guest.result.seconds}ث` : room.guest ? "لسه ما لعبش" : ""}</div></div>
          </div>
          {room.status === "done" ? (
            <div className="space-y-3">
              <div className="text-2xl font-extrabold text-[#146B5E] flex items-center justify-center gap-2"><Trophy className="w-7 h-7 text-[#9A6B16]" aria-hidden="true" /> الفائز: {room.winnerName}</div>
              <div className="text-right space-y-2">
                {room.questions.map((q, i) => (
                  <div key={i} className="rounded-2xl bg-[#F2EADB]/60 p-3 font-bold text-sm">{q.prompt}<div className="text-[#146B5E] font-extrabold">الإجابة: {q.correct}</div></div>
                ))}
              </div>
            </div>
          ) : !room.myResult ? (
            <button type="button" onClick={startPlay} className="tactile-btn tactile-btn-teal w-full py-3.5 rounded-2xl font-extrabold text-lg inline-flex items-center justify-center gap-2"><Play className="w-5 h-5" aria-hidden="true" /> ابدأ اللعب</button>
          ) : (
            <div className="font-extrabold text-[#5C6370]">خلصت! مستني أخوك يخلص عشان النتيجة تظهر… (الصفحة بتتحدث لوحدها)</div>
          )}
          <button type="button" onClick={() => setRoom(null)} className="text-sm font-extrabold text-[#2457A7] underline min-h-[44px]">تحدي جديد</button>
        </section>
      )}
      {room && playing && (
        <section className="rafiq-wowfit tactile-card rounded-3xl p-6 space-y-3" data-testid="duel-play">
          <BattleProvider total={room.questions.length} setKey={`duel:${room.code}`} lastResult={lastBattle} />
          <div className="text-xs font-extrabold text-[#5C6370]">سؤال {qIdx + 1} من {room.questions.length}</div>
          <div className="font-extrabold text-xl">{room.questions[qIdx].prompt}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {room.questions[qIdx].options.map((opt) => (
              <button key={opt} type="button" onClick={() => void answer(opt)}
                className="rafiq-question-option rounded-2xl border-2 border-[#E4D9C8] bg-white px-4 py-3 font-extrabold text-right min-h-[52px] hover:border-[#7A4FB5]">{opt}</button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
