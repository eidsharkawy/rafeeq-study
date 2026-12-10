"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, GraduationCap, PartyPopper } from "lucide-react";
import type { FinalsAnswer, FinalsDaySet, FinalsSetItem } from "@/lib/finals-revision";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { normalizeAnswer } from "@/lib/learn-shared";
import { BackButton } from "@/components/BackButton";

/** One short finals-revision set for today. Instant feedback, then the day is marked done. */
export default function FinalsRevisionPage() {
  const [set, setSet] = useState<FinalsDaySet | null | undefined>(undefined);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState<string | undefined>(undefined);
  const [answers, setAnswers] = useState<FinalsAnswer[]>([]);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    fetch("/api/finals-revision", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setSet((j?.set as FinalsDaySet | null) ?? null))
      .catch(() => setSet(null));
  }, []);

  if (set === undefined) return <main className="p-6 font-bold">
        <BackButton />بنجهّز مراجعة النهارده…</main>;
  if (!set || set.items.length === 0) {
    return (
      <main className="p-6 space-y-3">
        <BackButton />
        <h1 className="text-lg font-extrabold flex items-center gap-2">
          <GraduationCap className="w-6 h-6 text-[#2457A7]" /> مراجعة الامتحانات
        </h1>
        <p className="font-bold text-[#5C6370]">مفيش مراجعة النهارده. الجمعة إجازة، وباقي الأيام المجموعة بتظهر هنا.</p>
        <Link href="/" className="font-bold text-[#2457A7] inline-flex items-center min-h-[44px] px-2 -mx-2">ارجع للرئيسية</Link>{" "}
        <Link href="/exam-plan" className="font-bold text-[#7A4FB5]">عندك امتحان قريب؟ اعمل خطة مذاكرة على تاريخه</Link>
      </main>
    );
  }
  if (finished || set.status === "done") {
    const score = answers.filter((a) => a.correct).length;
    return (
      <main className="p-6 space-y-3">
        <BackButton />
        <h1 className="text-lg font-extrabold flex items-center gap-2">
          <PartyPopper className="w-6 h-6 text-[#146B5E]" /> خلصت مراجعة النهارده
        </h1>
        {answers.length > 0 && (
          <p className="font-bold">جبت {score} من {answers.length} في {set.subjectName}. برافو عليك!</p>
        )}
        <Link href="/" className="font-bold text-[#2457A7] inline-flex items-center min-h-[44px] px-2 -mx-2">ارجع للرئيسية</Link>
      </main>
    );
  }

  const item: FinalsSetItem = set.items[index];
  const prompt =
    item.kind === "question" ? item.prompt : item.kind === "word" ? `ما معنى: ${item.word}` : `${item.a} × ${item.b} = ؟`;

  const choose = (v: string) => {
    if (reveal !== undefined) return;
    setValue(v);
    setReveal(item.answer);
    setAnswers((prev) => [
      ...prev,
      { kind: item.kind, id: item.id, correct: normalizeAnswer(v) === normalizeAnswer(item.answer) },
    ]);
  };

  const next = async () => {
    if (index + 1 < set.items.length) {
      setIndex(index + 1);
      setValue("");
      setReveal(undefined);
      return;
    }
    await fetch("/api/finals-revision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "complete", day: set.day, answers }),
    }).catch(() => null);
    setFinished(true);
  };

  return (
    <main className="rafiq-qfit rafiq-qfit-standalone max-w-2xl mx-auto">
        <BackButton />
      <h1 className="text-lg font-extrabold flex items-center gap-2">
        <GraduationCap className="w-6 h-6 text-[#2457A7]" /> مراجعة الامتحانات — {set.subjectName}
      </h1>
      <p className="text-xs font-bold text-[#5C6370]">
        سؤال {index + 1} من {set.items.length}
        {item.unit ? ` • ${item.unit}` : ""}
      </p>
      <BattleProvider
        total={set.items.length}
        setKey={"finals-revision:" + set.items.map((i) => i.id).join(",")}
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
