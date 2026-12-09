"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BellRing, CalendarCheck, Presentation, Send, Sparkles, Target } from "lucide-react";
import { NewBadge } from "../NewBadge";
import { HomeworkPhotoQuestions, type HomeworkChildOpt } from "./HomeworkPhotoQuestions";

interface SaturdayRow {
  child: { id: string; name: string; avatar: string };
  weekKey: string; started: boolean; completed: boolean;
  summary: { total: number; correct: number; improved: string[]; stillWrong: string[]; message: string };
}
interface Data {
  saturday: SaturdayRow[];
  familyMonthly: {
    configured: boolean; target: number; reward: string;
    perChild: Array<{ child: { id: string; name: string; avatar: string }; answered: number }>;
    progress: { answered: number; pct: number; remaining: number; done: boolean };
  };
  kids: HomeworkChildOpt[];
}

/**
 * Parent controls for the next ten features: Saturday test results
 * («اتحسن في إيه ولسه بيغلط في إيه»), monthly family goal + reward,
 * board-photo questions (same approval gate, photo never stored),
 * smart-reminder manual send.
 */
export function TenMoreParentCard() {
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [target, setTarget] = useState("");
  const [reward, setReward] = useState("");
  const [showBoard, setShowBoard] = useState(false);

  const load = useCallback(() => {
    fetch("/api/parent/ten-more", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((j: Data | null) => {
        setData(j);
        if (j?.familyMonthly.configured) {
          setTarget(String(j.familyMonthly.target));
          setReward(j.familyMonthly.reward);
        }
      })
      .catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function saveGoal() {
    const res = await fetch("/api/parent/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "family-monthly-set", target: Number(target), reward }),
    }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : await res?.json().catch(() => null);
    if (!res?.ok) { setMsg(j?.error || "مش قادر أحفظ الهدف"); return; }
    setMsg("هدف العيلة الشهري اتحفظ ✅");
    load();
  }

  async function sendSmart() {
    setMsg("ببعت التذكيرات المستحقة…");
    const res = await fetch("/api/parent/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "smart-reminders-send" }),
    }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    if (!j) { setMsg("مش قادر أبعت دلوقتي"); return; }
    setMsg(j.skipped === "friday"
      ? "النهارده الجمعة — مفيش تذكير"
      : j.sent > 0
        ? `اتبعت ${j.sent} تذكير ذكي للأجهزة المفعّلة ✅`
        : "مفيش تذكير مستحق دلوقتي (لسه بدري على وقت المذاكرة المقترح، أو اتبعت قبل كده، أو مفيش أجهزة مفعّلة)");
  }

  if (!data) return null;
  const fam = data.familyMonthly;
  return (
    <section className="space-y-4" data-testid="parent-ten-more">
      <h2 className="text-lg font-extrabold flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> جديد: اختبار السبت + هدف العيلة + سبورة + تذكير ذكي
      </h2>
      {msg && <div className="font-extrabold text-[#146B5E]">{msg}</div>}

      <div className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold flex flex-wrap items-center gap-2">
          <CalendarCheck className="w-5 h-5 text-[#C44A20]" aria-hidden="true" />
          اختبار السبت من دفتر الأخطاء <NewBadge featureId="saturday-test" />
        </h3>
        {data.saturday.map((row) => (
          <div key={row.child.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-3.5 space-y-1">
            <div className="font-extrabold">{row.child.avatar} {row.child.name}
              <span className="text-xs font-bold text-[#5C6370]"> — أسبوع {row.weekKey}</span>
            </div>
            <p className="text-sm font-bold text-[#1F242B] leading-relaxed">
              {row.started ? row.summary.message : "لسه ما عملش اختبار السبت الأسبوع ده."}
              {row.started && !row.completed ? " (لسه ما كمّلش الاختبار)" : ""}
            </p>
          </div>
        ))}
        <p className="text-xs font-bold text-[#5C6370]">كل سبت اختبار قصير من أخطاء الأسبوع، والنتيجة هنا: اتحسن في إيه ولسه بيغلط في إيه.</p>
      </div>

      <div className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold flex flex-wrap items-center gap-2">
          <Target className="w-5 h-5 text-[#C44A20]" aria-hidden="true" />
          هدف عائلي شهري <NewBadge featureId="family-monthly-goal" />
        </h3>
        {fam.configured && (
          <>
            <div className="h-3.5 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
              <div className="h-full rounded-full bg-[#C44A20] transition-all" style={{ width: `${fam.progress.pct}%` }} />
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-extrabold">
              <span className="px-2.5 py-1 rounded-full bg-[#C44A20]/10 text-[#C44A20]">
                {fam.progress.answered}/{fam.target} ({fam.progress.pct}%){fam.progress.done ? " — وصلوا! 🎉" : ` — فاضل ${fam.progress.remaining}`}
              </span>
              {fam.perChild.map((k) => (
                <span key={k.child.id} className="px-2.5 py-1 rounded-full bg-[#F2EADB] text-[#5C6370]">{k.child.avatar} {k.child.name}: {k.answered}</span>
              ))}
            </div>
          </>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr_auto] gap-2">
          <input value={target} onChange={(e) => setTarget(e.target.value)} inputMode="numeric"
            placeholder="عدد الأسئلة" aria-label="هدف الشهر بعدد الأسئلة"
            className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] px-3.5 py-2.5 text-sm font-bold outline-none" />
          <input value={reward} onChange={(e) => setReward(e.target.value)} maxLength={120}
            placeholder="الجائزة العائلية (مثال: خروجة آيس كريم)" aria-label="الجائزة العائلية"
            className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] px-3.5 py-2.5 text-sm font-bold outline-none" />
          <button type="button" onClick={() => void saveGoal()}
            className="tactile-btn tactile-btn-teal px-5 py-2.5 rounded-xl font-extrabold min-h-[44px]">
            {fam.configured ? "حدّث الهدف" : "حط الهدف"}
          </button>
        </div>
        <p className="text-xs font-bold text-[#5C6370]">العيلة كلها بتجمع أسئلة الشهر مع بعض (الجمعة إجازة ومش بتتحسب)، والجائزة من اختيارك وبتظهر للأولاد في «تقدمي».</p>
      </div>

      <div className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold flex flex-wrap items-center gap-2">
          <Presentation className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" />
          أسئلة من صورة السبورة <NewBadge featureId="board-questions" />
        </h3>
        <p className="text-xs sm:text-sm font-bold text-[#5C6370] leading-relaxed">
          صوّر سبورة الفصل وتتحول لأسئلة مراجعة لنفس اليوم. الصورة مش بتتخزنش على السيرفر، ومفيش سؤال بيوصل للطفل غير بعد ما تراجعه وتعلّم عليه «اعتماد» بنفسك.
        </p>
        {!showBoard ? (
          <button type="button" onClick={() => setShowBoard(true)} data-testid="parent-board-open"
            className="tactile-btn tactile-btn-soft px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 min-h-[44px]">
            <Presentation className="w-4 h-4" aria-hidden="true" /> صوّر السبورة واعمل أسئلة
          </button>
        ) : (
          <HomeworkPhotoQuestions
            variant="board"
            kids={data.kids}
            defaultChildId={data.kids[0]?.id || ""}
            onCreated={(m) => { setMsg(m); setShowBoard(false); }}
            onCancel={() => setShowBoard(false)}
          />
        )}
      </div>

      <div className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold flex flex-wrap items-center gap-2">
          <BellRing className="w-5 h-5 text-[#2457A7]" aria-hidden="true" />
          تذكير ذكي حسب الجدول <NewBadge featureId="smart-reminder" />
        </h3>
        <p className="text-xs sm:text-sm font-bold text-[#5C6370] leading-relaxed">
          الإشعار بيتبعت قبل وقت المذاكرة المقترح من جدول كل طفل (مش وقت ثابت)، مرة واحدة لكل وقت مذاكرة في اليوم، والجمعة مفيش تذكير.
          الإرسال التلقائي محتاج مهمة مجدولة على السيرفر تنادي <span dir="ltr" className="font-mono">/api/push/smart</span> كل كام دقيقة بهيدر
          <span dir="ltr" className="font-mono"> x-push-cron-secret</span> (متغير <span dir="ltr" className="font-mono">PUSH_CRON_SECRET</span>).
          لحد ما تتظبط، الزر ده بيبعت التذكيرات المستحقة دلوقتي يدوياً.
        </p>
        <button type="button" onClick={() => void sendSmart()}
          className="px-4 py-2.5 rounded-xl font-extrabold border-2 border-[#E4D9C8] bg-white inline-flex items-center gap-2 min-h-[44px]">
          <Send className="w-4 h-4" aria-hidden="true" /> ابعت التذكيرات المستحقة دلوقتي
        </button>
      </div>
    </section>
  );
}
