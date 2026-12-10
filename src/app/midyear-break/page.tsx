"use client";

import React, { useEffect, useState } from "react";
import { BackButton } from "@/components/BackButton";
import Link from "next/link";
import { CheckCircle2, Palmtree, PartyPopper } from "lucide-react";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { normalizeAnswer } from "@/lib/learn-shared";
import type { MidyearAnswer, MidyearChildPayload } from "@/lib/midyear-break";

/** مجموعة إجازة نصف السنة الخفيفة لليوم المجدول. رد فوري، ومن غير أي ضغط. */
export default function MidyearBreakPage() {
  const [plan, setPlan] = useState<MidyearChildPayload | null | undefined>(undefined);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState<string | undefined>(undefined);
  const [answers, setAnswers] = useState<MidyearAnswer[]>([]);
  const [finished, setFinished] = useState<{ score: number; total: number } | null>(null);

  useEffect(() => {
    fetch("/api/learn/midyear-break", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setPlan((j as MidyearChildPayload | null) ?? null))
      .catch(() => setPlan(null));
  }, []);

  if (plan === undefined) return <main className="p-6 font-bold">
        <BackButton />بنجهّز مجموعة الإجازة…</main>;

  const set = plan?.set ?? null;
  if (!plan || plan.state !== "scheduled" || !set || set.items.length === 0) {
    const message =
      plan?.state === "upcoming"
        ? "خطة إجازة نصف السنة لسه هتبدأ بعد الامتحانات، من ٨ يناير. دلوقتي ركّز في الامتحانات وبس."
        : plan?.state === "friday"
          ? "النهارده الجمعة إجازة 🎉 مفيش مجموعة النهارده."
          : plan?.state === "disabled"
            ? "خطة الإجازة متوقفة دلوقتي."
            : "النهارده راحة، مفيش مجموعة. ولو فاتك يوم قبل كده عادي خالص — مفيش تعويض ولا خصم.";
    return (
      <main className="p-6 space-y-3">
        <BackButton />
        <h1 className="text-lg font-extrabold flex items-center gap-2">
          <Palmtree className="w-6 h-6 text-[#146B5E]" /> خطة إجازة نصف السنة
        </h1>
        <p className="font-bold text-[#5C6370]">{message}</p>
        <Link href="/" className="font-bold text-[#146B5E] inline-flex items-center min-h-[44px] px-2 -mx-2">ارجع للرئيسية</Link>
      </main>
    );
  }

  if (finished || set.status === "done") {
    const score = finished?.score ?? set.score ?? answers.length;
    const total = finished?.total ?? set.items.length;
    return (
      <main className="p-6 space-y-3">
        <BackButton />
        <h1 className="text-lg font-extrabold flex items-center gap-2">
          <PartyPopper className="w-6 h-6 text-[#146B5E]" /> خلصت مجموعة النهارده
        </h1>
        <p className="font-bold">
          جبت {score} من {total}. برافو عليك يا بطل 🎉 ارتاح بقى، المجموعة الجاية في يومها المجدول.
        </p>
        <Link href="/" className="font-bold text-[#146B5E] inline-flex items-center min-h-[44px] px-2 -mx-2">ارجع للرئيسية</Link>
      </main>
    );
  }

  const item = set.items[index];
  const prompt =
    item.kind === "question" ? item.prompt : item.kind === "word" ? `ما معنى: ${item.word}` : `${item.a} × ${item.b} = ؟`;

  const choose = (v: string) => {
    if (reveal !== undefined) return;
    setValue(v);
    setReveal(item.answer);
    setAnswers((prev) => [...prev, { kind: item.kind, id: item.id, chosen: v }]);
  };

  const next = async () => {
    if (index + 1 < set.items.length) {
      setIndex(index + 1);
      setValue("");
      setReveal(undefined);
      return;
    }
    const localScore = answers.filter((a, i) =>
      normalizeAnswer(a.chosen) === normalizeAnswer(set.items[i].answer)
    ).length;
    try {
      const r = await fetch("/api/learn/midyear-break", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const j = r.ok ? await r.json() : null;
      setFinished(
        j && typeof j.score === "number"
          ? { score: j.score, total: j.total }
          : { score: localScore, total: set.items.length }
      );
    } catch {
      setFinished({ score: localScore, total: set.items.length });
    }
  };

  return (
    <main className="rafiq-qfit rafiq-qfit-standalone max-w-2xl mx-auto">
        <BackButton />
      <h1 className="text-lg font-extrabold flex items-center gap-2">
        <Palmtree className="w-6 h-6 text-[#146B5E]" /> مجموعة الإجازة الخفيفة
      </h1>
      <p className="text-xs font-bold text-[#5C6370]">
        سؤال {index + 1} من {set.items.length}
        {item.unit ? ` • ${item.unit}` : ""} • على مهلك، مفيش وقت ولا ضغط
      </p>
      <BattleProvider
        total={set.items.length}
        setKey={"midyear-break:" + set.items.map((i) => i.id).join(",")}
        lastResult={reveal !== undefined && answers.length > 0 ? { key: item.id, correct: normalizeAnswer(value) === normalizeAnswer(item.answer) } : null}
      />
      <ChoiceQuestion
        question={{
          id: item.id,
          question_type: item.kind === "question" ? item.question_type : "mcq",
          prompt,
          options: item.options,
        }}
        value={value}
        onChange={choose}
        reveal={reveal}
        mode="instant"
        explainKind={item.kind}
      />
      {reveal !== undefined && (
        <div className="rafiq-next-bar flex justify-end">
        <button
          onClick={next}
          className="inline-flex min-h-[52px] items-center gap-1.5 rounded-2xl bg-[#146B5E] text-white font-bold px-6 py-3 cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" /> {index + 1 < set.items.length ? "اللي بعده" : "خلّصت"}
        </button>
        </div>
      )}
    </main>
  );
}
