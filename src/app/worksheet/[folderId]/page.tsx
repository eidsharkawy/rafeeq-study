"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowRight, Printer, Shuffle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import type { VocabWord } from "@/lib/types";

type SheetType = "list" | "fill" | "match" | "dictation";

const SHEET_TYPES: Array<{ id: SheetType; label: string; desc: string }> = [
  { id: "list", label: "قائمة الكلمات", desc: "الكلمة ومعناها ومثال للمذاكرة" },
  { id: "fill", label: "أكمل الحروف", desc: "حروف ناقصة يكملها الطفل" },
  { id: "match", label: "وصّل", desc: "وصّل الكلمة بمعناها" },
  { id: "dictation", label: "إملاء", desc: "سطور فاضية وولي الأمر يملي الكلمات" },
];

/** Small deterministic PRNG so the sheet and its answer key stay in sync for a given seed. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function blankOut(word: string, rand: () => number): string {
  return word
    .split("")
    .map((ch, i) => (i === 0 || !/[a-z]/i.test(ch) ? ch : rand() < 0.5 ? "_" : ch))
    .join(" ");
}

const LETTERS = "أبجدهوزحطيكلمنسعفصقرشتثخذضظغ".split("");

function WorksheetInner() {
  const { folderId } = useParams<{ folderId: string }>();
  const searchParams = useSearchParams();
  const pagesParam = (searchParams.get("pages") || "").trim();
  const { authenticated, activeChild } = useApp();
  const [title, setTitle] = useState("");
  const [words, setWords] = useState<VocabWord[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<SheetType>("fill");
  const [count, setCount] = useState(15);
  const [seed, setSeed] = useState(1);
  const [answerKey, setAnswerKey] = useState(true);

  const loadKey = `${folderId}|${pagesParam}|${authenticated}`;
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey);
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey);
    setLoading(true);
  }

  useEffect(() => {
    if (!authenticated) return;
    fetch(`/api/folders/${encodeURIComponent(folderId)}${pagesParam ? `?pages=${encodeURIComponent(pagesParam)}` : ""}`, {
      cache: "no-store",
    })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "تعذر تحميل المجلد");
        return json;
      })
      .then((json) => {
        // One random shuffle seed per loaded sheet (was set on mount;
        // the sheet only renders after this load, so timing is the same).
        setSeed(Math.floor(Math.random() * 1e9));
        setTitle(json.folder?.name || "");
        const seen = new Set<string>();
        const list = ((json.words || []) as VocabWord[]).filter((w) => {
          const k = w.word.trim().toLowerCase();
          if (!k || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        setWords(list);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "تعذر التحميل"))
      .finally(() => setLoading(false));
  }, [folderId, pagesParam, authenticated]);

  const picked = useMemo(() => shuffle(words, rng(seed)).slice(0, count), [words, seed, count]);
  const matchMeanings = useMemo(
    () => shuffle(picked.map((w, i) => ({ id: i, meaning: w.meaning_ar })), rng(seed + 7)),
    [picked, seed]
  );
  const blanks = useMemo(() => {
    const rand = rng(seed + 13);
    return picked.map((w) => blankOut(w.word, rand));
  }, [picked, seed]);

  if (!authenticated) {
    return (
      <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="font-bold text-lg text-[#1F242B]">أوراق العمل لولي الأمر فقط</div>
        <Link href="/parent" className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-block">
          دخول ولي الأمر
        </Link>
      </div>
    );
  }
  if (loading) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (error) return <div className="tactile-card rounded-3xl p-8 text-center font-bold text-[#C93B3B]">{error}</div>;

  const sheetTitle = SHEET_TYPES.find((t) => t.id === type)?.label || "";

  return (
    <div className="space-y-5">
      {/* Controls (hidden when printing) */}
      <div className="no-print tactile-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Link
            href={`/folder/${folderId}${pagesParam ? `?pages=${encodeURIComponent(pagesParam)}` : ""}`}
            className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5"
          >
            <ArrowRight className="w-4 h-4" />
            <span>رجوع للدرس</span>
          </Link>
          <h1 className="text-xl font-extrabold text-[#1F242B]">ورقة عمل: {title}</h1>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={picked.length === 0}
            className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Printer className="w-4 h-4" />
            <span>اطبع / احفظ PDF</span>
          </button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {SHEET_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setType(t.id)}
              className={`p-3 rounded-2xl border-2 text-right ${
                type === t.id ? "border-[#2457A7] bg-[#2457A7]/8" : "border-[#E4D9C8] bg-[#FAF6EE]"
              }`}
            >
              <div className="font-extrabold text-sm text-[#1F242B]">{t.label}</div>
              <div className="text-[11px] text-[#5C6370]">{t.desc}</div>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm font-bold text-[#1F242B]">
          <label className="flex items-center gap-2">
            عدد الكلمات:
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="px-2 py-1 rounded-lg border border-[#E4D9C8] bg-[#FFFDF9]"
            >
              {[5, 10, 15, 20, 30, 50].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span className="text-xs text-[#5C6370]">(المتاح {words.length})</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={answerKey} onChange={(e) => setAnswerKey(e.target.checked)} />
            صفحة الإجابات
          </label>
          <button
            type="button"
            onClick={() => setSeed(Math.floor(Math.random() * 1e9))}
            className="tactile-btn tactile-btn-soft px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Shuffle className="w-4 h-4" />
            <span>كلمات/ترتيب جديد</span>
          </button>
        </div>
      </div>

      {picked.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center font-bold text-[#5C6370]">لا توجد كلمات في هذا الدرس</div>
      ) : (
        <div className="worksheet bg-[#FFFDF9] rounded-3xl border border-[#E4D9C8] p-6 sm:p-8 space-y-5">
          <div className="flex justify-between items-end gap-4 border-b-2 border-[#1F242B] pb-3">
            <div>
              <div className="text-xl font-extrabold text-[#1F242B]">{sheetTitle}</div>
              <div className="text-sm text-[#5C6370]">{title}</div>
            </div>
            <div className="text-sm font-bold text-[#1F242B] space-y-1 text-left">
              <div>الاسم: {activeChild?.name ? activeChild.name : "................"}</div>
              <div>التاريخ: ................</div>
            </div>
          </div>

          {type === "list" && (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-[#F2EADB]">
                  <th className="border border-[#D1C3AE] p-2 w-8">#</th>
                  <th className="border border-[#D1C3AE] p-2">Word</th>
                  <th className="border border-[#D1C3AE] p-2">المعنى</th>
                  <th className="border border-[#D1C3AE] p-2">Example</th>
                </tr>
              </thead>
              <tbody>
                {picked.map((w, i) => (
                  <tr key={w.id} className="break-inside-avoid">
                    <td className="border border-[#D1C3AE] p-2 text-center">{i + 1}</td>
                    <td className="border border-[#D1C3AE] p-2 font-english font-bold text-base" dir="ltr">
                      {w.emoji} {w.word}
                    </td>
                    <td className="border border-[#D1C3AE] p-2">{w.meaning_ar}</td>
                    <td className="border border-[#D1C3AE] p-2 font-english text-xs" dir="ltr">
                      {w.example_en || ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {type === "fill" && (
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 list-none">
              {picked.map((w, i) => (
                <li
                  key={w.id}
                  className="flex items-center justify-between gap-3 border-b border-dotted border-[#D1C3AE] pb-2 break-inside-avoid"
                >
                  <span className="flex items-center gap-2 text-sm text-[#1F242B]">
                    <span className="font-bold text-[#5C6370] w-6">{i + 1}.</span>
                    <span>
                      {w.emoji} {w.meaning_ar}
                    </span>
                  </span>
                  <span className="font-english font-extrabold text-2xl tracking-wider" dir="ltr">
                    {blanks[i]}
                  </span>
                </li>
              ))}
            </ol>
          )}

          {type === "match" && (
            <div className="grid grid-cols-2 gap-8">
              <ol className="space-y-3 list-none" dir="ltr">
                {picked.map((w, i) => (
                  <li key={w.id} className="flex items-center gap-2 font-english font-bold text-lg">
                    <span className="w-6 text-[#5C6370]">{i + 1}.</span>
                    <span className="flex-1">{w.word}</span>
                    <span className="text-[#5C6370] text-base">(&nbsp;&nbsp;&nbsp;&nbsp;)</span>
                  </li>
                ))}
              </ol>
              <ol className="space-y-3 list-none">
                {matchMeanings.map((m, i) => (
                  <li key={m.id} className="flex items-center gap-2 text-lg">
                    <span className="w-6 font-bold text-[#5C6370]">{LETTERS[i % LETTERS.length]}.</span>
                    <span>{m.meaning}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {type === "dictation" && (
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 list-none">
              {picked.map((w, i) => (
                <li key={w.id} className="flex items-end gap-3 break-inside-avoid">
                  <span className="font-bold text-[#5C6370] w-6">{i + 1}.</span>
                  <span className="flex-1 border-b-2 border-dotted border-[#5C6370] h-9" />
                </li>
              ))}
            </ol>
          )}

          {answerKey && type !== "list" && (
            <div className="answer-key pt-5 border-t-2 border-dashed border-[#D1C3AE] space-y-2">
              <div className="font-extrabold text-[#1F242B]">
                {type === "dictation" ? "الكلمات اللي هتمليها (لولي الأمر):" : "الإجابات:"}
              </div>
              <ol className="grid grid-cols-2 sm:grid-cols-4 gap-1 text-sm list-none" dir="ltr">
                {picked.map((w, i) => (
                  <li key={w.id} className="font-english">
                    {i + 1}. {w.word}
                    {type === "match" &&
                      ` → ${LETTERS[matchMeanings.findIndex((m) => m.id === i) % LETTERS.length]}`}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function WorksheetPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />}>
        <WorksheetInner />
      </Suspense>
    </AppShell>
  );
}
