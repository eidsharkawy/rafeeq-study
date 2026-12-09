"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BellRing, Calculator, CalendarCheck, ChevronLeft, Layers, Map as MapIcon,
  Target, Timer, Volume2,
} from "lucide-react";
import { useApp } from "./AppProvider";
import { NewBadge } from "./NewBadge";
import { RafiqFace } from "./learn/RafiqFace";
import { MASTERY_BAND_META, type SubjectMastery } from "@/lib/ten-more-core";
import { speakArabicAudio, stopSpeaking } from "@/lib/tts";

async function getJson(url: string) {
  const r = await fetch(url, { cache: "no-store" }).catch(() => null);
  return r?.ok ? r.json().catch(() => null) : null;
}

function Tile({ href, Icon, cls, title, sub, featureId, testId }: {
  href: string; Icon: typeof Calculator; cls: string; title: string; sub: string; featureId: string; testId: string;
}) {
  return (
    <Link href={href} data-testid={testId}
      className="tactile-card tactile-card-interactive rounded-3xl px-3.5 py-3 flex items-center gap-2.5 min-h-[64px]">
      <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${cls}`}>
        <Icon className="w-5 h-5" aria-hidden="true" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex flex-wrap items-center gap-1.5 font-extrabold text-sm text-[#1F242B] leading-snug">
          {title} <NewBadge featureId={featureId} />
        </span>
        <span className="block text-[11px] sm:text-xs font-bold text-[#5C6370] leading-snug">{sub}</span>
      </span>
      <ChevronLeft className="w-4 h-4 shrink-0 text-[#5C6370]" aria-hidden="true" />
    </Link>
  );
}

/**
 * «النهارده» compact daily tiles: daily life-math, Saturday mistake test,
 * one-minute word sprint, bedtime voice flashcards. Small tiles only —
 * the full tools live on their own pages.
 */
export function TodayTenMoreTiles() {
  const { activeChild } = useApp();
  const [math, setMath] = useState<{ friday: boolean; solved?: boolean; kindLabel?: string } | null>(null);
  const [sat, setSat] = useState<{ isSaturday: boolean; available: number; completed: boolean; started: boolean; summary: { correct: number; total: number } } | null>(null);
  const [record, setRecord] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([
      getJson("/api/learn/ten-more?view=daily-math"),
      getJson("/api/learn/ten-more?view=saturday"),
      getJson("/api/learn/ten-more?view=word-sprint"),
    ]).then(([m, s, w]) => {
      if (!alive) return;
      setMath(m); setSat(s); setRecord(w?.record ?? null);
    });
    return () => { alive = false; };
  }, [activeChild?.id]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="today-ten-more">
      {math && !math.friday && (
        <Tile href="/daily-math" Icon={Calculator} cls="bg-[#2457A7]/10 text-[#2457A7]"
          title="مسألة اليوم من الحياة" featureId="daily-math" testId="today-daily-math"
          sub={math.solved ? "خلصتها النهارده ✅" : `مسألة ${math.kindLabel || ""} على قد مستواك`} />
      )}
      {sat && (
        <Tile href="/saturday-test" Icon={CalendarCheck} cls="bg-[#C44A20]/12 text-[#C44A20]"
          title="اختبار السبت من دفتر الأخطاء" featureId="saturday-test" testId="today-saturday-test"
          sub={sat.completed
            ? `خلصته: ${sat.summary.correct}/${sat.summary.total} ✅`
            : sat.isSaturday
              ? sat.available > 0 ? `النهارده السبت — ${Math.min(8, sat.available)} أسئلة من أخطاء الأسبوع` : "النهارده السبت — دفتر أخطائك فاضي 🎉"
              : "كل سبت اختبار قصير من أخطاء الأسبوع"} />
      )}
      <Tile href="/word-sprint" Icon={Timer} cls="bg-[#7A4FB5]/12 text-[#7A4FB5]"
        title="تحدي الكلمات في دقيقة" featureId="word-sprint" testId="today-word-sprint"
        sub={record ? `رقمك القياسي: ${record} كلمة صح` : "كم كلمة تقدر تترجمها صح في دقيقة؟"} />
      <Tile href="/bedtime-flashcards" Icon={Layers} cls="bg-[#3B3F8F]/12 text-[#3B3F8F]"
        title="بطاقات قبل النوم بصوت رفيق" featureId="bedtime-flashcards" testId="today-bedtime-flashcards"
        sub="رفيق يقرأ الكلمات الصعبة وإنت تردد وراه" />
    </div>
  );
}

interface FamilyMonthly {
  configured: boolean; target: number; reward: string;
  perChild: Array<{ child: { id: string; name: string; avatar: string }; answered: number }>;
  progress: { answered: number; pct: number; remaining: number; done: boolean };
}
interface WeeklySummary { best: string; goal: string; spoken: string; weekFrom: string; weekTo: string }

/** «تقدمي»: monthly family goal + student mastery map + weekly voice summary. */
export function ProgressTenMoreCards() {
  const { activeChild } = useApp();
  const [family, setFamily] = useState<FamilyMonthly | null>(null);
  const [mastery, setMastery] = useState<{ subjects: SubjectMastery[]; weakest: SubjectMastery | null } | null>(null);
  const [weekly, setWeekly] = useState<WeeklySummary | null>(null);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.all([
      getJson("/api/learn/ten-more?view=family-monthly"),
      getJson("/api/learn/ten-more?view=mastery"),
      getJson("/api/learn/ten-more?view=weekly-summary"),
    ]).then(([f, m, w]) => {
      if (!alive) return;
      setFamily(f); setMastery(m); setWeekly(w);
    });
    return () => { alive = false; stopSpeaking(); };
  }, [activeChild?.id]);

  async function speakWeekly() {
    if (!weekly) return;
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    setSpeaking(true);
    await speakArabicAudio(weekly.spoken, { onEnd: () => setSpeaking(false) }).catch(() => setSpeaking(false));
    setSpeaking(false);
  }

  return (
    <div className="space-y-4 mb-4">
      {family?.configured && (
        <section className="tactile-card rounded-3xl p-4 space-y-2.5" data-testid="family-monthly-goal">
          <h3 className="font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
            <Target className="w-5 h-5 text-[#C44A20]" aria-hidden="true" />
            هدف العيلة الشهري <NewBadge featureId="family-monthly-goal" />
          </h3>
          <p className="text-sm font-bold text-[#5C6370]">
            العيلة كلها توصل لـ {family.target} سؤال الشهر ده — الجائزة: <b className="text-[#1F242B]">{family.reward}</b>
          </p>
          <div className="h-3.5 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]" role="progressbar"
            aria-valuenow={family.progress.pct} aria-valuemin={0} aria-valuemax={100} aria-label="تقدم هدف العيلة الشهري">
            <div className="h-full rounded-full bg-[#C44A20] transition-all" style={{ width: `${family.progress.pct}%` }} />
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs font-extrabold">
            <span className="px-2.5 py-1 rounded-full bg-[#C44A20]/10 text-[#C44A20]">
              {family.progress.answered}/{family.target} ({family.progress.pct}%)
              {family.progress.done ? " — وصلنا! 🎉" : ` — فاضل ${family.progress.remaining}`}
            </span>
            {family.perChild.map((k) => (
              <span key={k.child.id} className="px-2.5 py-1 rounded-full bg-[#F2EADB] text-[#5C6370]">
                {k.child.avatar} {k.child.name}: {k.answered}
              </span>
            ))}
          </div>
        </section>
      )}

      {mastery && mastery.subjects.length > 0 && (
        <section className="tactile-card rounded-3xl p-4 space-y-2.5" data-testid="mastery-map">
          <h3 className="font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
            <MapIcon className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
            خريطة إتقاني <NewBadge featureId="mastery-map" />
          </h3>
          <p className="text-xs font-bold text-[#5C6370]">موادك بالألوان — اضغط على أي مادة واشتغل عليها، وابدأ بالأضعف.</p>
          <div className="space-y-2">
            {mastery.subjects.map((s) => {
              const meta = MASTERY_BAND_META[s.band];
              const isWeakest = mastery.weakest?.subject_id === s.subject_id && s.attempted > 0;
              return (
                <Link key={s.subject_id} href={`/folder/${s.subject_id}`}
                  className={`block rounded-2xl border-2 p-3 ${isWeakest ? "border-[#C44A20]/50 bg-[#C44A20]/5" : "border-[#E4D9C8] bg-[#FFFDF9]"}`}>
                  <span className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[#1F242B]">
                    {s.subject_name}
                    <span className={`px-2 py-0.5 rounded-full text-[11px] ${meta.cls}`}>{meta.label}{s.attempted > 0 ? ` ${s.pct}%` : ""}</span>
                    {isWeakest && <span className="text-[11px] text-[#C44A20]">← ابدأ من هنا</span>}
                    <span className="ms-auto text-[11px] font-bold text-[#5C6370]">{s.mastered}/{s.attempted} متقن</span>
                  </span>
                  <span className="mt-1.5 block h-2.5 rounded-full bg-[#F2EADB] overflow-hidden">
                    <span className={`block h-full rounded-full ${meta.bar}`} style={{ width: `${s.attempted > 0 ? s.pct : 0}%` }} />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {weekly && (
        <section className="tactile-card rounded-3xl p-4" data-testid="weekly-voice-summary">
          <div className="flex items-start gap-3">
            <RafiqFace mood="happy" feedback={false} className="w-14 sm:w-16" />
            <div className="flex-1 min-w-0 space-y-2">
              <h3 className="font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
                <Volume2 className="w-5 h-5 text-[#2457A7]" aria-hidden="true" />
                رفيق بيقولك عن أسبوعك <NewBadge featureId="weekly-voice-summary" />
              </h3>
              <p className="text-sm font-bold text-[#1F242B] leading-relaxed">{weekly.best}</p>
              <p className="text-sm font-bold text-[#146B5E] leading-relaxed">{weekly.goal}</p>
              <button type="button" onClick={() => void speakWeekly()}
                className="tactile-btn tactile-btn-teal px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 min-h-[44px]">
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                {speaking ? "وقف الصوت" : "اسمعها بصوت رفيق"}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

interface ReminderState {
  enabled: boolean; leadMin: number;
  plan: { windowStart: string | null; remindAt: string | null; dueNow: boolean; reason: string };
  alreadySent: boolean;
}

/** Smart reminder settings (progress tab, next to push): from the student's own schedule. */
export function SmartReminderCard() {
  const { activeChild } = useApp();
  const [state, setState] = useState<ReminderState | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    let alive = true;
    void getJson("/api/learn/ten-more?view=smart-reminder").then((j) => alive && setState(j));
    return () => { alive = false; };
  }, [activeChild?.id]);

  async function save(enabled: boolean, leadMin: number) {
    const res = await fetch("/api/learn/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "smart-reminder-set", enabled, leadMin }),
    }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    if (j) { setState(j); setMsg("اتحفظ ✅"); }
  }

  if (!state) return null;
  return (
    <section className="tactile-card rounded-3xl p-4 space-y-2.5" data-testid="smart-reminder-card">
      <h3 className="font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
        <BellRing className="w-5 h-5 text-[#2457A7]" aria-hidden="true" />
        تذكير ذكي حسب جدولك <NewBadge featureId="smart-reminder" />
      </h3>
      <p className="text-xs sm:text-sm font-bold text-[#5C6370] leading-relaxed">
        {state.plan.windowStart
          ? <>إشعار قبل وقت مذاكرتك المقترح من جدولك ({state.plan.windowStart}) بـ {state.leadMin} دقيقة — يعني الساعة {state.plan.remindAt} النهارده، مش وقت ثابت.{state.alreadySent ? " (اتبعت النهارده ✅)" : ""}</>
          : state.plan.reason}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void save(!state.enabled, state.leadMin)}
          aria-pressed={state.enabled}
          className={`px-4 py-2.5 rounded-xl font-extrabold text-sm min-h-[44px] ${state.enabled ? "bg-[#146B5E] text-white" : "bg-[#F2EADB]"}`}>
          {state.enabled ? "شغال (اقفله)" : "مقفول (شغّله)"}
        </button>
        {[5, 10, 15, 30].map((m) => (
          <button key={m} type="button" onClick={() => void save(state.enabled, m)}
            aria-pressed={state.leadMin === m}
            className={`px-3 py-2.5 rounded-xl font-extrabold text-sm min-h-[44px] ${state.leadMin === m ? "bg-[#2457A7] text-white" : "bg-[#F2EADB]"}`}>
            قبلها بـ {m} د
          </button>
        ))}
        <Link href="/schedule" className="text-xs font-extrabold text-[#2457A7] hover:underline inline-flex items-center gap-1 min-h-[44px]">
          عدّل جدولك <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
      {msg && <div className="text-sm font-extrabold text-[#146B5E]">{msg}</div>}
      <p className="text-[11px] font-bold text-[#5C6370]">
        الإرسال التلقائي بيشتغل بمهمة مجدولة على السيرفر بتنادي نقطة الإشعارات كل كام دقيقة؛ لحد ما تتظبط، ولي الأمر يقدر يبعت التذكيرات المستحقة بزر من لوحته. لازم تفعيل إشعارات الجهاز من الكارت اللي تحت.
      </p>
    </section>
  );
}
