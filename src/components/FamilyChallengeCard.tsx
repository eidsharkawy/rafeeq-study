"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Crown, Gift, Trophy, Users, Check, Medal, Plus, Save, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";

interface Standing {
  rank: number;
  is_leader: boolean;
  is_winner: boolean;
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
  active_days: number;
}
interface Week {
  week_key: string;
  finished: boolean;
  standings: Standing[];
  winner_ids: string[];
  prize: {
    options: string[];
    custom_options: boolean;
    choices: Array<{ child_id: string; option: string | null; delivered_at: string | null }>;
  };
}
interface Challenge {
  me: string | null;
  is_friday: boolean;
  days_left: number;
  formula_text: string;
  current: Week;
  previous: Week;
  reward_suggestions: Array<{ child_id: string; title: string }>;
}


/**
 * تحدي العيلة الأسبوعي (idea 3): ترتيب كل الإخوات بنقاط عادلة حسب الصف،
 * وبطل الأسبوع اللي خلص يختار مكافأة صغيرة من اختيارات ولي الأمر.
 * variant="parent" يضيف تحرير الاختيارات وتأكيد التسليم.
 * نقطة التكامل: تتحط في لوحة ولي الأمر و/أو «النهارده» جنب SiblingCompetitionCard.
 */
export function FamilyChallengeCard({ variant = "child" }: { variant?: "child" | "parent" }) {
  const { activeChild } = useApp();
  const [data, setData] = useState<Challenge | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<string[] | null>(null);

  const load = useCallback(() => {
    fetch("/api/family-challenge", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("x"))))
      .then((j) => setData(j))
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load, activeChild?.id]);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/family-challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "حصلت مشكلة، جرّب تاني");
      if (j.challenge) setData(j.challenge);
      else load();
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصلت مشكلة");
    } finally {
      setBusy(false);
    }
  };

  if (failed) return null;
  if (!data) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" data-testid="family-challenge-loading" />;
  if (data.current.standings.length < 2) return null;

  // Prize week: Friday the current week just finished; otherwise last week.
  const prizeWeek = data.current.finished ? data.current : data.previous;
  const winners = prizeWeek.standings.filter((s) => s.is_winner);
  const myChoice = prizeWeek.prize.choices.find((c) => c.child_id === data.me);
  const iAmWinner = Boolean(data.me && prizeWeek.winner_ids.includes(data.me));
  const optionsDraft = draft ?? data.current.prize.options;

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="family-challenge">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Users className="w-5 h-5 text-[#C44A20]" /> تحدي العيلة الأسبوعي
        </h2>
        <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          {data.is_friday
            ? "الجمعة إجازة — دي النتيجة النهائية"
            : data.days_left === 1
              ? "النهارده الخميس، آخر يوم"
              : `فاضل ${data.days_left} أيام (السبت للخميس)`}
        </span>
      </div>

      <ol className="space-y-2" data-testid="family-challenge-standings">
        {data.current.standings.map((s) => (
          <li
            key={s.id}
            className={`flex flex-wrap items-center gap-3 p-3 rounded-2xl border ${
              s.id === data.me ? "border-[#2457A7]/40 bg-[#2457A7]/5" : "border-[#E4D9C8] bg-[#FAF6EE]"
            }`}
          >
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-extrabold ${s.rank === 1 ? "bg-[#E6A817]/20 text-[#9A6B16]" : s.rank === 2 ? "bg-[#5C6370]/12 text-[#5C6370]" : s.rank === 3 ? "bg-[#C44A20]/12 text-[#C44A20]" : "bg-[#F2EADB] text-[#5C6370]"}`} aria-label={`المركز ${s.rank}`}>
              {s.rank <= 3 ? <Medal className="w-5 h-5" aria-hidden="true" /> : s.rank}
            </span>
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0" style={{ background: `${s.color}22` }}>
              {s.avatar}
            </span>
            <div className="flex-1 min-w-[170px]">
              <div className="font-extrabold text-[#1F242B] truncate inline-flex items-center gap-1.5">
                {s.name}
                {s.is_leader && <Crown className="w-4 h-4 text-[#9A6B16]" />}
              </div>
              <div className="text-[11px] font-bold text-[#5C6370]">
                {s.grade_level} • هدفه {s.target} سؤال/يوم • جاوب {s.answered} سؤال الأسبوع ده في {s.active_days} أيام
              </div>
              <div className="mt-1.5 h-2.5 rounded-full bg-[#EDE3D2] overflow-hidden" role="progressbar" aria-valuenow={s.score} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full" style={{ width: `${Math.min(100, s.score)}%`, background: s.color }} />
              </div>
            </div>
            <div className="text-left shrink-0">
              <div className="text-lg font-extrabold text-[#1F242B]">{s.score}</div>
              <div className="text-[10px] font-bold text-[#5C6370]">نتيجة الأسبوع من ١٠٠</div>
              {s.today_points != null && (
                <div className="mt-1 inline-block rounded-lg bg-[#146B5E]/10 px-2 py-0.5 text-[11px] font-extrabold text-[#146B5E]" data-testid={`family-today-points-${s.id}`}>
                  نقاط اليوم {s.today_points} من ١٠٠
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>

      <p className="text-[11px] leading-relaxed text-[#5C6370]">{data.formula_text}</p>

      {winners.length > 0 && (
        <div className="p-3.5 rounded-2xl border border-[#E6A817]/50 bg-[#E6A817]/10 space-y-2.5" data-testid="family-challenge-prize">
          <div className="font-extrabold text-[#1F242B] flex items-center gap-2 text-sm">
            <Trophy className="w-4 h-4 text-[#9A6B16]" />
            بطل الأسبوع اللي خلص: {winners.map((w) => `${w.avatar} ${w.name}`).join(" و")}
            {winners.length > 1 ? " (تعادل — كل واحد يختار مكافأته)" : ""}
          </div>

          {prizeWeek.prize.choices.map((c) => {
            const w = winners.find((x) => x.id === c.child_id);
            if (!w) return null;
            return (
              <div key={c.child_id} className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#1F242B]">
                <Gift className="w-4 h-4 text-[#C44A20]" />
                {c.option ? (
                  <>
                    <span>
                      {w.name} اختار: «{c.option}»{c.delivered_at ? " — اتسلمت ✅" : ""}
                    </span>
                    {variant === "parent" && !c.delivered_at && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => post({ action: "delivered", weekKey: prizeWeek.week_key, childId: c.child_id })}
                        className="rounded-xl bg-[#146B5E] text-white text-xs font-extrabold px-3 py-1.5 min-h-[36px] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" /> اتسلمت
                      </button>
                    )}
                  </>
                ) : (
                  <span className="text-[#5C6370]">{w.name} لسه ما اختارش مكافأته</span>
                )}
              </div>
            );
          })}

          {variant === "child" && iAmWinner && !myChoice?.option && (
            <div className="space-y-2">
              <p className="text-sm font-extrabold text-[#1F242B]">🎉 مبروك يا بطل! اختار مكافأتك:</p>
              <div className="flex flex-wrap gap-2">
                {prizeWeek.prize.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={busy}
                    onClick={() => post({ action: "choose", weekKey: prizeWeek.week_key, option: opt })}
                    className="rounded-2xl bg-[#C44A20] text-white text-sm font-extrabold px-4 py-2.5 min-h-[44px] cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                    data-testid="family-prize-option"
                  >
                    <Gift className="w-4 h-4" aria-hidden="true" /> {opt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {variant === "parent" && !data.current.finished && (
        <div className="space-y-2" data-testid="family-challenge-options-editor">
          <div className="text-sm font-extrabold text-[#1F242B]">مكافآت بطل الأسبوع ده (يختار واحدة):</div>
          {optionsDraft.map((opt, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={opt}
                maxLength={60}
                onChange={(e) => {
                  const next = [...optionsDraft];
                  next[i] = e.target.value;
                  setDraft(next);
                }}
                className="flex-1 min-w-0 rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 py-2 text-sm font-bold text-[#1F242B]"
                aria-label={`اختيار مكافأة ${i + 1}`}
              />
              {optionsDraft.length > 2 && (
                <button
                  type="button"
                  onClick={() => setDraft(optionsDraft.filter((_, j) => j !== i))}
                  className="rounded-xl bg-[#F2EADB] text-[#5C6370] text-xs font-extrabold px-3 min-h-[40px] cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> احذف
                </button>
              )}
            </div>
          ))}
          {data.reward_suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <span className="text-[11px] font-bold text-[#5C6370] py-1.5">من مكافآتك الحالية:</span>
              {[...new Set(data.reward_suggestions.map((r) => r.title))].slice(0, 6).map((title) => (
                <button
                  key={title}
                  type="button"
                  disabled={optionsDraft.includes(title) || optionsDraft.length >= 5}
                  onClick={() => setDraft([...optionsDraft, title])}
                  className="rounded-full bg-[#146B5E]/10 text-[#146B5E] text-[11px] font-extrabold px-2.5 py-1.5 min-h-[36px] cursor-pointer disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> {title}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            {optionsDraft.length < 5 && (
              <button
                type="button"
                onClick={() => setDraft([...optionsDraft, ""])}
                className="rounded-xl bg-[#F2EADB] text-[#5C6370] text-xs font-extrabold px-3 py-2 min-h-[40px] cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> اختيار
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => post({ action: "set-options", weekKey: data.current.week_key, options: optionsDraft })}
              className="rounded-xl bg-[#2457A7] text-white text-xs font-extrabold px-4 py-2 min-h-[40px] cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" /> احفظ الاختيارات
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-bold text-[#C93B3B]">
          {error}
        </p>
      )}
    </section>
  );
}
