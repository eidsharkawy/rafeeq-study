"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, Crown, Medal, Swords, Timer, Trophy, Users, Calculator, Hourglass, LibraryBig } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { SiblingCompetitionCard } from "@/components/SiblingCompetitionCard";

interface Player {
  id: string;
  name: string;
  avatar: string;
  color: string;
}
interface Challenge {
  id: string;
  kind: "grade" | "times";
  title: string;
  eligible: boolean;
  my_status: "new" | "started" | "done";
  size: number;
  seconds: number;
  board: Array<Player & { done: boolean; score: number; total: number; points: number; duration_sec: number }>;
}
interface Hub {
  day: string | null;
  is_friday: boolean;
  next_day: string;
  week: string;
  ends_at: string;
  me: string;
  challenges: Challenge[];
  leaderboard: Array<Player & { week_points: number; total_points: number; wins: number; week_result: number }>;
}


function dayLabel(isoDay: string): string {
  return new Intl.DateTimeFormat("ar-EG", { weekday: "long", timeZone: "Asia/Riyadh" }).format(
    new Date(`${isoDay}T12:00:00+03:00`)
  );
}

export default function ChallengesPage() {
  const { activeChild } = useApp();
  const [hub, setHub] = useState<Hub | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/learn/challenges", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("x"))))
      .then(setHub)
      .catch(() => setFailed(true));
  }, [activeChild?.id]);

  return (
    <AppShell>
      <section className="tactile-card rounded-3xl p-5 sm:p-7 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#9A6B16]/12 text-[#9A6B16] text-xs font-bold">
            <Swords className="w-3.5 h-3.5" />
            <span>تحدي اليوم</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">مين هيكسب تحدي النهارده؟</h1>
          <p className="text-sm text-[#5C6370]">كل يوم من السبت للخميس تحدي جديد، نفس الأسئلة لكل الإخوات اللي في نفس الصف، ومحاولة واحدة بس في اليوم. الجمعة إجازة، ولو فاتك يوم عادي، تحدي اليوم اللي بعده مستنيك. الأول ياخد وسام بطل التحدي.</p>
        </div>
        {hub && <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">{hub.is_friday ? `التحدي الجاي ${dayLabel(hub.next_day)}` : "بيخلص آخر النهارده"}</span>}
      </section>

      <div className="mb-5">
        <SiblingCompetitionCard variant="child" />
      </div>

      {failed ? (
        <div className="tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[#5C6370]">معرفناش نحمّل التحديات، جرّب تاني.</div>
      ) : !hub ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            {hub.is_friday ? (
              <div className="tactile-card rounded-3xl p-6 text-sm font-bold text-[#5C6370]" data-testid="challenge-friday">
                النهارده الجمعة إجازة 🎉 مفيش تحدي جديد النهارده، ونقطك وترتيبك محفوظين زي ما هما. التحدي الجاي يوم {dayLabel(hub.next_day)}.
              </div>
            ) : hub.challenges.filter((c) => c.eligible).length === 0 ? (
              <div className="tactile-card rounded-3xl p-6 text-sm font-bold text-[#5C6370]">
                مفيش تحدي لصفك النهارده. التحدي بيشتغل لما يكون فيه أخ أو أخت معاك في نفس الصف.
              </div>
            ) : null}
            {hub.challenges
              .filter((c) => c.eligible)
              .map((c) => (
                <section key={c.id} className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid={`challenge-${c.kind}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${c.kind === "times" ? "bg-[#C44A20]/12 text-[#C44A20]" : "bg-[#2457A7]/10 text-[#2457A7]"}`}>
                        {c.kind === "times" ? <Calculator className="w-6 h-6" aria-hidden="true" /> : <LibraryBig className="w-6 h-6" aria-hidden="true" />}
                      </div>
                      <div>
                        <h2 className="text-lg font-extrabold text-[#1F242B]">{c.title}</h2>
                        <p className="text-xs text-[#5C6370] inline-flex items-center gap-1">
                          <Timer className="w-3.5 h-3.5" />
                          {c.kind === "times" ? `جاوب أكتر عدد في ${c.seconds} ثانية` : `${c.size} أسئلة من كتب صفك • السرعة بتزوّد نقطك`}
                        </p>
                      </div>
                    </div>
                    {c.my_status === "done" ? (
                      <span className="px-4 py-2 rounded-xl bg-[#146B5E]/10 text-[#146B5E] text-sm font-bold inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> خلصته
                      </span>
                    ) : (
                      <Link href={`/challenges/${c.id}`} className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-2xl text-sm font-bold inline-flex items-center gap-1.5">
                        {c.my_status === "started" ? "كمّل التحدي" : "ابدأ التحدي"} <ChevronLeft className="w-4 h-4" />
                      </Link>
                    )}
                  </div>
                  <div className="space-y-2">
                    {c.board.map((p, i) => (
                      <div
                        key={p.id}
                        className={`flex items-center gap-3 p-2.5 rounded-2xl border ${p.id === hub.me ? "border-[#2457A7]/40 bg-[#2457A7]/5" : "border-[#E4D9C8] bg-[#FAF6EE]"}`}
                      >
                        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-extrabold ${p.done && i === 0 ? "bg-[#E6A817]/20 text-[#9A6B16]" : p.done && i === 1 ? "bg-[#5C6370]/12 text-[#5C6370]" : p.done && i === 2 ? "bg-[#C44A20]/12 text-[#C44A20]" : "bg-[#F2EADB] text-[#5C6370]"}`}>{p.done ? (i < 3 ? <Medal className="w-5 h-5" aria-hidden="true" /> : i + 1) : <Hourglass className="w-4 h-4" aria-hidden="true" />}</span>
                        <span className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-lg" style={{ background: `${p.color}22` }}>{p.avatar}</span>
                        <span className="flex-1 font-bold text-[#1F242B]">{p.name}</span>
                        {p.done ? (
                          <span className="text-sm font-extrabold text-[#1F242B]">
                            {p.points} نقطة تحدي <span className="text-xs font-bold text-[#5C6370]">({p.score}/{p.total} صح)</span>
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-[#5C6370]">لسه ما لعبش</span>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
          </div>

          <aside className="tactile-card rounded-3xl p-5 space-y-3 h-fit" data-testid="family-leaderboard">
            <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#9A6B16]" /> ترتيب العيلة
            </h2>
            <p className="text-[11px] font-bold text-[#5C6370]">«نتيجة الأسبوع من ١٠٠» هي نتيجة مسابقة العيلة، و«نقاط تحدي اليوم الأسبوع ده» رقم تاني خالص.</p>
            {hub.leaderboard.length === 0 ? (
              <p className="text-sm text-[#5C6370]">لسه محدش لعب.</p>
            ) : (
              hub.leaderboard.map((p, i) => (
                <div key={p.id} data-testid="leaderboard-card" className={`p-3 rounded-2xl space-y-2 ${i === 0 && p.week_points > 0 ? "bg-[#9A6B16]/10 border border-[#9A6B16]/30" : "bg-[#FAF6EE] border border-[#E4D9C8]"}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 shrink-0 text-center font-extrabold text-[#5C6370]">{i === 0 && p.week_points > 0 ? <Crown className="w-5 h-5 text-[#9A6B16]" /> : i + 1}</span>
                    <span className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-lg" style={{ background: `${p.color}22` }}>{p.avatar}</span>
                    <span className="flex-1 min-w-0 font-extrabold text-[#1F242B] leading-snug break-words">{p.name}</span>
                    <span className="shrink-0 rounded-xl bg-[#146B5E]/12 px-2.5 py-1 text-center" data-testid="week-result">
                      <span className="block text-base font-extrabold leading-none text-[#146B5E]">{p.week_result}</span>
                      <span className="block text-[10px] font-bold text-[#146B5E]">نتيجة الأسبوع من ١٠٠</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ps-8 text-[11px] font-bold text-[#5C6370]">
                    <span className="inline-flex items-center gap-1"><Medal className="w-3 h-3 shrink-0" /> {p.wins} مرة بطل • إجمالي التحدي {p.total_points}</span>
                    <span className="text-[#1F242B]"><span className="text-sm font-extrabold">{p.week_points}</span> نقاط تحدي اليوم الأسبوع ده</span>
                  </div>
                </div>
              ))
            )}
            <p className="text-[11px] text-[#5C6370] flex items-start gap-1.5 pt-1">
              <Users className="w-3.5 h-3.5 mt-0.5 shrink-0" /> نتيجة كل يوم بتتحسب تاني يوم، والأول بياخد وسام 👑 و٢٥ XP. نقاط تحدي اليوم مجموعها من السبت للخميس، ونتيجة الأسبوع من ١٠٠ هي نتيجة مسابقة العيلة.
            </p>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
