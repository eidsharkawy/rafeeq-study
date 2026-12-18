"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Home } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { NewBadge } from "@/components/NewBadge";

interface Item {
  question_id: string; subject_name: string; lesson_name: string;
  question: { id: string; question_type: string; prompt: string; options: string[] };
  answered: boolean; correct: boolean | null; correct_answer: string | null; explanation_ar: string | null;
}
interface Payload {
  isSaturday: boolean; started: boolean; available: number; completed: boolean;
  summary: { total: number; correct: number; improved: string[]; stillWrong: string[]; message: string };
  items: Item[];
}

/** اختبار السبت: أسئلة قصيرة من دفتر أخطاء الأسبوع، والنتيجة بتروح لولي الأمر. */
function Inner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<Payload | null>(null);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const childKey = activeChild?.id ?? "";
  const [prevChildKey, setPrevChildKey] = useState(childKey);
  if (prevChildKey !== childKey) {
    setPrevChildKey(childKey);
    setData(null);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const peek = await fetch("/api/learn/ten-more?view=saturday", { cache: "no-store" }).catch(() => null);
      let payload = peek?.ok ? ((await peek.json()) as Payload) : null;
      // Build the snapshot only on Saturday itself.
      if (payload?.isSaturday && !payload.started && payload.available > 0) {
        const started = await fetch("/api/learn/ten-more?view=saturday&start=1", { cache: "no-store" }).catch(() => null);
        if (started?.ok) payload = (await started.json()) as Payload;
      }
      if (cancelled) return;
      setData(payload);
      if (payload) {
        const firstOpen = payload.items.findIndex((i) => !i.answered);
        setIndex(firstOpen === -1 ? payload.items.length : firstOpen);
        setValue(""); setReveal(undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeChild?.id]);

  async function answer(v: string) {
    const item = data?.items[index];
    if (!item || busy || reveal !== undefined) return;
    setValue(v); setBusy(true);
    const res = await fetch("/api/learn/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "saturday-answer", questionId: item.question_id, answer: v }),
    }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!j) return;
    const updated = (j.items as Item[]).find((i) => i.question_id === item.question_id);
    setReveal(updated?.correct_answer || "");
    setData(j as Payload);
  }

  if (!data) return <div className="max-w-2xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  const item = data.items[index];
  const done = data.items.length > 0 && index >= data.items.length;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="rafiq-q-head tactile-card rounded-3xl p-6 text-center space-y-2">
        <CalendarCheck className="w-10 h-10 text-[#C44A20] mx-auto" aria-hidden="true" />
        <h1 className="text-2xl sm:text-3xl font-extrabold flex flex-wrap items-center justify-center gap-2">
          اختبار السبت من دفتر الأخطاء <NewBadge featureId="saturday-test" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">كل سبت اختبار قصير من أخطاء الأسبوع، عشان نشوف اتحسنت في إيه ولسه بتغلط في إيه.</p>
      </section>

      {!data.started && (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <RafiqFace mood="happy" feedback={false} className="w-20 mx-auto" />
          <div className="font-extrabold text-xl">
            {data.isSaturday
              ? data.available === 0 ? "دفتر أخطائك فاضي — مفيش اختبار النهارده 🎉" : "بنجهز اختبارك…"
              : "الاختبار بيكون يوم السبت"}
          </div>
          <p className="text-sm font-bold text-[#5C6370]">
            {data.isSaturday
              ? "برافو، مفيش أخطاء مفتوحة الأسبوع ده."
              : `عندك ${data.available} ${data.available === 1 ? "غلطة" : "غلطات"} في الدفتر — تعالى السبت الجاي نختبرهم، أو راجعهم دلوقتي من دفتر الأخطاء.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/mistakes" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">دفتر الأخطاء</Link>
            <Link href="/" className="px-5 py-2.5 rounded-xl text-sm font-bold border-2 border-[#E4D9C8] bg-white inline-flex items-center gap-2"><Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي</Link>
          </div>
        </section>
      )}

      {data.started && item && (
        <section className="rafiq-qfit" data-testid="saturday-test-question">
          <div className="text-sm font-extrabold text-[#5C6370]">
            سؤال {index + 1} من {data.items.length} — {item.subject_name}{item.lesson_name ? ` • ${item.lesson_name}` : ""}
          </div>
          <BattleProvider
            total={data.items.filter((i) => !i.answered).length}
            setKey={"saturday-test:" + data.items.map((i) => i.question_id).join(",")}
            lastResult={reveal !== undefined ? { key: item.question_id, correct: item.correct === true } : null}
          />
          <ChoiceQuestion question={item.question} value={value} onChange={(v) => void answer(v)}
            reveal={reveal} disabled={busy} mode="instant" explainKind="none" />
          {reveal !== undefined && (
            <div className="rafiq-next-bar">
            <button type="button"
              onClick={() => { setIndex(index + 1); setValue(""); setReveal(undefined); }}
              className="tactile-btn tactile-btn-teal w-full px-5 py-3 rounded-2xl font-extrabold min-h-[48px]">
              {index + 1 >= data.items.length ? "شوف النتيجة" : "السؤال اللي بعده ←"}
            </button>
            </div>
          )}
        </section>
      )}

      {data.started && done && (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="saturday-test-result">
          <RafiqFace mood={data.summary.stillWrong.length === 0 ? "happy" : "thinking"} feedback={false} className="w-24 mx-auto" />
          <div className="text-4xl font-extrabold text-[#146B5E]">{data.summary.correct}/{data.summary.total}</div>
          <p className="font-extrabold text-[#1F242B] leading-relaxed">{data.summary.message}</p>
          <p className="text-xs font-bold text-[#5C6370]">النتيجة دي باينة لولي الأمر في لوحته: اتحسنت في إيه ولسه بتغلط في إيه.</p>
          <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي
          </Link>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
