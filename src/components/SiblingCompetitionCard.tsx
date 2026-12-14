"use client";

import React, { useEffect, useState } from "react";
import { Crown, Swords, Trophy } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { RafiqFace } from "@/components/learn/RafiqFace";

interface Player {
  id: string;
  name: string;
  avatar: string;
  color: string;
  grade_level: string;
  target: number;
  score: number;
  elapsed_days?: number;
  today_points?: number | null;
  answered: number;
  correct: number;
  sets: number;
  active_days: number;
  days: Array<{ day: string; answered: number; correct: number; sets: number; accuracy: number; points: number }>;
}
interface Week {
  week_key: string;
  days: string[];
  finished: boolean;
  players: Player[];
  leader_id: string | null;
  tie: boolean;
  winner_id: string | null;
}
interface Competition {
  me: string | null;
  today: string;
  is_friday: boolean;
  phase: "live" | "finished";
  days_left: number;
  next_week_key: string;
  formula: { text: string; targets: Array<{ id: string; name: string; target: number }> };
  current: Week;
  history: Week[];
}

const DAY_NAMES = ["السبت", "الأحد", "الاتنين", "التلات", "الأربع", "الخميس"];

function weekLabel(weekKey: string): string {
  const fmt = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", timeZone: "Asia/Riyadh" });
  return `أسبوع ${fmt.format(new Date(`${weekKey}T12:00:00+03:00`))}`;
}

function PlayerBar({ p, me, crown }: { p: Player; me: string | null; crown: boolean }) {
  return (
    <div
      className={`p-3.5 rounded-2xl border ${p.id === me ? "border-[#2457A7]/40 bg-[#2457A7]/5" : "border-[#E4D9C8] bg-[#FAF6EE]"}`}
      data-testid={`sibling-player-${p.id}`}
    >
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl shrink-0" style={{ background: `${p.color}22` }}>
          {p.avatar}
        </span>
        <div className="flex-1 min-w-0">
          <div className="font-extrabold text-[#1F242B] flex items-center gap-1.5 min-w-0">
            <span className="truncate">{p.name}</span>
            {crown && <Crown className="w-5 h-5 shrink-0 text-[#9A6B16]" />}
          </div>
          <div className="text-[11px] font-bold text-[#5C6370]">
            {p.grade_level} • هدفه {p.target} سؤال في اليوم • جاوب {p.answered} سؤال الأسبوع ده
          </div>
        </div>
        <div className="text-left shrink-0" data-testid={`sibling-score-${p.id}`}>
          <div className="text-xl font-extrabold text-[#1F242B]">{p.score}</div>
          <div className="text-[10px] font-bold text-[#5C6370]">نتيجة الأسبوع من ١٠٠</div>
          {p.today_points != null && (
            <div className="mt-1 inline-block rounded-lg bg-[#146B5E]/10 px-2 py-0.5 text-[11px] font-extrabold text-[#146B5E]" data-testid={`sibling-today-points-${p.id}`}>
              نقاط اليوم {p.today_points}
            </div>
          )}
        </div>
      </div>
      <div className="mt-2.5 h-3 rounded-full bg-[#EDE3D2] overflow-hidden" role="progressbar" aria-valuenow={p.score} aria-valuemin={0} aria-valuemax={100}>
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${Math.min(100, Math.max(0, p.score))}%`, background: p.color }}
        />
      </div>
      <div className="mt-2 flex gap-1" aria-label="نقاط كل يوم">
        {p.days.map((d, i) => (
          <span
            key={d.day}
            title={`${DAY_NAMES[i]}: ${d.points} نقطة (${d.answered} سؤال، دقة ${d.accuracy}٪)`}
            className={`flex-1 text-center text-[10px] font-bold rounded-lg py-1 ${d.answered > 0 ? "bg-[#146B5E]/10 text-[#146B5E]" : "bg-[#F2EADB] text-[#9AA0AA]"}`}
          >
            {DAY_NAMES[i].slice(0, 3)} {d.points > 0 ? d.points : "—"}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Weekly sibling competition card (مسابقة بين الإخوات).
 * variant="child" reads /api/learn/…, variant="parent" reads /api/parent/…
 * and also shows past weeks. Friday is rest/results day — no scoring.
 */
export function SiblingCompetitionCard({ variant = "child" }: { variant?: "child" | "parent" }) {
  const { activeChild } = useApp();
  const [data, setData] = useState<Competition | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const url = variant === "parent" ? "/api/parent/sibling-competition" : "/api/learn/sibling-competition";
    fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("x"))))
      .then((j) => alive && setData(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [variant, activeChild?.id]);

  if (failed) return null;
  if (!data) return <div className="h-56 rounded-3xl bg-[#F2EADB] animate-pulse" data-testid="sibling-competition-loading" />;

  const { current } = data;
  const [a, b] = current.players;
  const leader = current.players.find((p) => p.id === current.leader_id);
  const winner = current.players.find((p) => p.id === current.winner_id);
  const rafiqText = data.is_friday
    ? winner
      ? `النهارده الجمعة إجازة 🎉 وبطل الأسبوع اللي خلص هو ${winner.name} 👑 المسابقة الجديدة تبدأ بكره السبت.`
      : current.tie
        ? "النهارده الجمعة إجازة 🎉 والأسبوع خلص تعادل! إنتو الاتنين أبطال، والمسابقة الجديدة تبدأ بكره السبت."
        : "النهارده الجمعة إجازة 🎉 المسابقة الجديدة تبدأ بكره السبت، استعدوا يا أبطال."
    : current.tie
      ? "تعادل لحد دلوقتي! كل واحد فيكم قريب من هدفه، اللي هيكمل النهارده هيتقدم."
      : leader
        ? `${leader.name} متقدم دلوقتي، بس لسه فيه ${data.days_left === 1 ? "يوم واحد" : `${data.days_left} أيام`} والمسابقة ممكن تتقلب في أي وقت. يلا يا أبطال 💪`
        : "المسابقة لسه بتبدأ! كل واحد يلعب على هدفه حسب سنه، واللي يقرب من هدفه أكتر يكسب.";

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="sibling-competition">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Swords className="w-5 h-5 text-[#C44A20]" /> مسابقة بين الإخوات
          <span className="text-sm font-bold text-[#5C6370]">
            {a.name} ضد {b.name}
          </span>
        </h2>
        <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          {data.is_friday
            ? "الجمعة إجازة — النتيجة النهائية"
            : data.days_left === 1
              ? "النهارده الخميس، آخر يوم في المسابقة"
              : `فاضل ${data.days_left} أيام (السبت للخميس)`}
        </span>
      </div>

      <div className="flex items-start gap-3">
        <RafiqFace mood={winner || current.tie ? "happy" : "thinking"} feedback={false} showChild={false} className="w-14 shrink-0" />
        <p className="text-sm font-bold text-[#1F242B] leading-relaxed pt-1">{rafiqText}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {current.players.map((p) => (
          <PlayerBar key={p.id} p={p} me={data.me} crown={p.id === (current.winner_id || current.leader_id)} />
        ))}
      </div>

      <p className="text-[11px] leading-relaxed text-[#5C6370]">{data.formula.text}</p>

      {variant === "parent" && data.history.length > 0 && (
        <div className="pt-1 space-y-2" data-testid="sibling-competition-history">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2 text-sm">
            <Trophy className="w-4 h-4 text-[#9A6B16]" /> الأسابيع اللي فاتت
          </h3>
          {data.history.map((w) => {
            const wWinner = w.players.find((p) => p.id === w.winner_id);
            return (
              <div key={w.week_key} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] text-sm">
                <span className="font-bold text-[#5C6370]">{weekLabel(w.week_key)}</span>
                {w.players.map((p) => (
                  <span key={p.id} className="font-bold text-[#1F242B]">
                    {p.avatar} {p.name}: {p.score}
                  </span>
                ))}
                <span className="font-extrabold text-[#9A6B16]">
                  {wWinner ? `👑 ${wWinner.name}` : w.tie ? "تعادل 🤝" : "محدش لعب"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
