"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { KeyRound, Play, Plus, Trophy, Users, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { WowHeader, useRafiqVoice, wowGet, wowPost } from "@/components/WowShared";
import { BattleProvider } from "@/components/learn/BattleArena";
import { FAMILY_ROLES } from "@/lib/wow-core";

interface Room {
  code: string; subjectName: string; status: string;
  questions: Array<{ prompt: string; options: string[] }>;
  players: Array<{ key: string; name: string; role: string; score: number | null; seconds: number | null; finished: boolean }>;
  winnerName: string | null; referee: string;
}

/** «تحدي العيلة المباشر»: family members join from their own devices with a
 *  room code, same questions, Rafiq referees. Family-only: the server checks
 *  the joining child belongs to the same family as the room owner — the code
 *  alone never lets a stranger in. Live standings poll every 3 seconds. */
/** Current time at the moment an event happens (kept out of render). */
function nowMs(): number {
  return Date.now();
}

function Inner() {
  const { activeChild } = useApp();
  const [subjects, setSubjects] = useState<Array<{ name: string; questions: number }>>([]);
  const [room, setRoom] = useState<Room | null>(null);
  const [playerKey, setPlayerKey] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<string>("أخ");
  const [joinCode, setJoinCode] = useState("");
  const [answers, setAnswers] = useState<string[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const startRef = useRef(0);
  const { speaking, speak, stop } = useRafiqVoice();

  // The name field follows the active child (it stays editable after).
  const childName = activeChild?.name || "";
  const [prevChildName, setPrevChildName] = useState<string | null>(null);
  if (prevChildName !== childName) {
    setPrevChildName(childName);
    if (childName) setName(childName);
  }

  useEffect(() => {
    void wowGet("family-subjects").then((j) => setSubjects(j?.subjects || []));
  }, [activeChild?.id]);

  const refresh = useCallback(async (code: string) => {
    const j = await wowGet("family-room", `&code=${encodeURIComponent(code)}`);
    if (j?.room) setRoom(j.room);
  }, []);
  useEffect(() => {
    if (!room || room.status === "done" || playing) return;
    const t = setInterval(() => void refresh(room.code), 3000);
    return () => clearInterval(t);
  }, [room, playing, refresh]);

  async function post(body: Record<string, unknown>) {
    setError("");
    const { ok, json } = await wowPost(body);
    if (!ok) { setError(json?.error || "حصلت مشكلة"); return null; }
    if (json.playerKey) setPlayerKey(json.playerKey);
    if (json.room) setRoom(json.room);
    return json;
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
      void wowPost({ action: "family-check", code, index, answer: opt })
        .then(({ ok, json }) => {
          if (ok && json?.ok) setLastBattle({ key: `family:${code}:${index}`, correct: Boolean(json.correct) });
        })
        .catch(() => undefined);
      return;
    }
    setPlaying(false);
    const json = await post({
      action: "family-submit", code: room.code, playerKey, answers: next,
      seconds: Math.round((nowMs() - startRef.current) / 1000),
    });
    if (json?.room?.referee) void speak(json.room.referee);
  }

  const me = room?.players.find((p) => p.key === playerKey);
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <WowHeader Icon={Users} cls="bg-[#7A4FB5]/12 text-[#7A4FB5]" featureId="family-live"
        title="تحدي العيلة المباشر"
        sub="بابا وماما والأولاد في مسابقة واحدة من أجهزتهم، ورفيق هو الحكم. غرفة بكود، وللعيلة الواحدة بس" />
      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700">{error}</div>}

      {!room && (
        <>
          <section className="tactile-card rounded-3xl p-5 space-y-3">
            <label className="block text-sm font-extrabold">اسمك في التحدي
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40}
                className="mt-1 w-full rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold min-h-[48px]" placeholder="مثال: بابا / حازم" />
            </label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="دورك في العيلة">
              {FAMILY_ROLES.map((r) => (
                <button key={r} type="button" onClick={() => setRole(r)} aria-pressed={role === r}
                  className={`px-4 py-2.5 rounded-full font-extrabold min-h-[44px] ${role === r ? "bg-[#7A4FB5] text-white" : "bg-[#F2EADB] text-[#5C6370]"}`}>
                  {r}
                </button>
              ))}
            </div>
          </section>
          <section className="tactile-card rounded-3xl p-5 space-y-3">
            <h2 className="font-extrabold flex items-center gap-2"><Plus className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> اعمل غرفة جديدة على مادة:</h2>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => (
                <button key={s.name} type="button"
                  onClick={() => void post({ action: "family-create", subjectName: s.name, playerName: name, role })}
                  className="px-4 py-3 rounded-2xl bg-[#7A4FB5] text-white font-extrabold min-h-[48px]">
                  {s.name} ({s.questions} سؤال)
                </button>
              ))}
              {!subjects.length && <div className="font-bold text-[#5C6370]">مفيش مادة فيها 5 أسئلة اختيار من متعدد لسه</div>}
            </div>
          </section>
          <section className="tactile-card rounded-3xl p-5 space-y-3">
            <h2 className="font-extrabold flex items-center gap-2"><KeyRound className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> معاك كود غرفة؟ ادخل بيه:</h2>
            <div className="flex gap-2">
              <input dir="ltr" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} maxLength={6}
                placeholder="ABC123" className="flex-1 min-w-0 rounded-2xl border-2 border-[#E4D9C8] p-3 font-extrabold text-center text-xl tracking-widest" />
              <button type="button" onClick={() => void post({ action: "family-join", code: joinCode, playerName: name, role })}
                className="tactile-btn tactile-btn-teal px-5 rounded-2xl font-extrabold inline-flex items-center gap-2">
                <KeyRound className="w-4 h-4" aria-hidden="true" /> ادخل
              </button>
            </div>
            <p className="text-xs font-bold text-[#5C6370]">الأمان: الدخول لازم يكون من حساب طفل في نفس العيلة، فالكود لوحده ما يدخّلش حد غريب.</p>
          </section>
        </>
      )}

      {room && !playing && (
        <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid="family-room">
          <div className="text-center space-y-1">
            <div className="font-extrabold text-lg">{room.subjectName} — {room.questions.length} أسئلة للكل</div>
            <div dir="ltr" className="text-4xl font-extrabold tracking-[0.3em] text-[#7A4FB5]">{room.code}</div>
            <div className="text-sm font-bold text-[#5C6370]">ادّي الكود ده لبابا وماما وإخواتك يدخلوا من أجهزتهم</div>
          </div>
          <div className="rounded-2xl bg-[#146B5E]/10 p-4 space-y-2">
            <div className="font-extrabold text-[#146B5E]">{room.referee}</div>
            <button type="button" onClick={() => (speaking ? stop() : void speak(room.referee))}
              className="text-sm font-extrabold text-[#146B5E] underline inline-flex items-center gap-1 min-h-[44px]">
              <Volume2 className="w-4 h-4" aria-hidden="true" /> {speaking ? "وقف الصوت" : "اسمع الحكم رفيق"}
            </button>
          </div>
          <div className="space-y-2" data-testid="family-standings">
            {[...room.players]
              .sort((a, b) => Number(b.finished) - Number(a.finished) || (b.score ?? 0) - (a.score ?? 0) || (a.seconds ?? 0) - (b.seconds ?? 0))
              .map((p, i) => (
                <div key={p.key} className={`rounded-2xl p-3.5 flex items-center gap-3 font-extrabold ${p.key === playerKey ? "bg-[#7A4FB5]/12 border-2 border-[#7A4FB5]/40" : "bg-[#F2EADB]/70"}`}>
                  <span className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-sm">{i + 1}</span>
                  <span className="flex-1">{p.name} <span className="text-xs text-[#5C6370]">({p.role})</span></span>
                  <span className="text-sm">{p.finished ? `${p.score}/${room.questions.length} في ${p.seconds}ث` : "لسه بيلعب…"}</span>
                </div>
              ))}
            {room.players.length < 2 && <div className="text-center font-bold text-[#5C6370]">مستنيين باقي العيلة… الصفحة بتتحدث لوحدها</div>}
          </div>
          {room.winnerName ? (
            <div className="text-center space-y-3">
              <div className="text-2xl font-extrabold text-[#146B5E] flex items-center justify-center gap-2">
                <Trophy className="w-7 h-7 text-[#9A6B16]" aria-hidden="true" /> الفائز: {room.winnerName}
              </div>
              <button type="button" onClick={() => { setRoom(null); setPlayerKey(""); }}
                className="tactile-btn tactile-btn-teal px-6 py-3 rounded-2xl font-extrabold min-h-[48px]">تحدي جديد</button>
            </div>
          ) : !me?.finished ? (
            <button type="button" onClick={startPlay} data-testid="family-play"
              className="tactile-btn tactile-btn-teal w-full py-4 rounded-2xl font-extrabold text-lg inline-flex items-center justify-center gap-2">
              <Play className="w-5 h-5" aria-hidden="true" /> ابدأ اللعب
            </button>
          ) : (
            <div className="text-center font-extrabold text-[#5C6370]">خلصت! الترتيب بيتحدث مباشرة لحد ما الكل يخلص…</div>
          )}
        </section>
      )}

      {room && playing && (
        <section className="rafiq-wowfit tactile-card rounded-3xl p-5 sm:p-6 space-y-3" data-testid="family-playing">
          <BattleProvider total={room.questions.length} setKey={`family-live:${room.code}`} lastResult={lastBattle} />
          <div className="text-xs font-extrabold text-[#5C6370]">سؤال {qIdx + 1} من {room.questions.length} — بسرعة وتركيز!</div>
          <div className="font-extrabold text-xl leading-relaxed">{room.questions[qIdx].prompt}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {room.questions[qIdx].options.map((opt) => (
              <button key={opt} type="button" onClick={() => void answer(opt)}
                className="rafiq-question-option rounded-2xl border-2 border-[#E4D9C8] bg-white px-4 py-3 font-extrabold text-right min-h-[52px] hover:border-[#7A4FB5]">
                {opt}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
