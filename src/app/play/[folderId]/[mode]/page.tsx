"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ConceptCardsGame } from "@/components/games/ConceptCardsGame";
import { DictationGame } from "@/components/games/DictationGame";
import { PronunciationGame } from "@/components/games/PronunciationGame";
import { FlashcardsGame } from "@/components/games/FlashcardsGame";
import { ListenPickGame } from "@/components/games/ListenPickGame";
import { MatchPairsGame } from "@/components/games/MatchPairsGame";
import { MemoryFlipGame } from "@/components/games/MemoryFlipGame";
import { SentenceHeroGame } from "@/components/games/SentenceHeroGame";
import { SpellBuilderGame } from "@/components/games/SpellBuilderGame";
import { SubjectQuizGame } from "@/components/games/SubjectQuizGame";
import { VocabMcqGame } from "@/components/games/VocabMcqGame";
import { WordCatchGame } from "@/components/games/WordCatchGame";
import { buildSmartQuizQuestions } from "@/lib/quiz-builder";
import { gameWordsFor, gameModeAllowedForSubject } from "@/lib/subject-games";
import type { QuizQuestion, StudyCard, VocabWord } from "@/lib/types";
import { foundationArtForFolder } from "@/lib/foundation";
import { FoundationArt } from "@/components/FoundationArt";

const MODE_TITLES: Record<string, string> = {
  flashcards: "بطاقات النطق",
  "vocab-mcq": "اختيار من متعدد",
  "listen-pick": "اسمع واختار",
  "match-pairs": "لعبة التوصيل",
  "word-catch": "صياد الكلمات",
  "memory-flip": "لعبة الذاكرة",
  "sentence-hero": "سباق البطل",
  "spell-builder": "رتّب الحروف",
  "subject-quiz": "الاختبار التفاعلي",
  "concept-cards": "بطاقات المفاهيم",
  dictation: "الإملاء",
  pronounce: "انطق الكلمة",
};

function PlayPageInner() {
  const params = useParams<{ folderId: string; mode: string }>();
  const searchParams = useSearchParams();
  const { folderId, mode } = params;
  const isWeakMode = folderId === "weak";
  const isReviewMode = folderId === "review";
  const isAllWordsMode = folderId === "all-words";
  const isVirtualFolder = isWeakMode || isReviewMode || isAllWordsMode;
  const pagesParam = (searchParams.get("pages") || "").trim();
  const activePagesList = pagesParam
    ? pagesParam
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .map((s) => Number(s))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 5000)
    : [];
  const activePagesLabel =
    activePagesList.length === 1
      ? activePagesList[0] === 0
        ? "كلمات بدون صفحة"
        : `صفحة ${activePagesList[0]}`
      : activePagesList.length > 1
        ? `صفحات ${activePagesList.map((p) => (p === 0 ? "غير مرقمة" : p)).join("، ")}`
        : "";

  const [title, setTitle] = useState("");
  const [subjectType, setSubjectType] = useState<string | null>(null);
  const [words, setWords] = useState<VocabWord[]>([]);
  const [cards, setCards] = useState<StudyCard[]>([]);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadKey = `${folderId}|${pagesParam}`;
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey);
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey);
    setLoading(true);
  }

  useEffect(() => {
    let active = true;

    if (isVirtualFolder) {
      const endpoint = isReviewMode
        ? "/api/review?limit=20"
        : isAllWordsMode
          ? "/api/words"
          : "/api/words?weakOnly=true";
      fetch(endpoint, { cache: "no-store" })
        .then((r) => r.json())
        .then((data) => {
          if (!active) return;
          setTitle(
            isReviewMode
              ? "راجع النهارده"
              : isAllWordsMode
                ? "كل كلماتي الإنجليزية"
                : "الكلمات الصعبة"
          );
          const list = (isReviewMode ? data.due : data.words) || [];
          setWords(isAllWordsMode ? list.slice(0, 40) : list);
        })
        .catch(() => {
          if (active) setError("تعذر تحميل الكلمات");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      const apiUrl = `/api/folders/${folderId}${
        pagesParam ? `?pages=${encodeURIComponent(pagesParam)}` : ""
      }`;
      fetch(apiUrl, { cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error("المجلد غير موجود");
          return r.json();
        })
        .then((data) => {
          if (!active) return;
          setTitle(data.folder?.name || "");
          setSubjectType(data.folder?.subject_type || null);
          const rawWords = (data.words || []) as VocabWord[];
          const uniqueMap = new Map<string, VocabWord>();
          for (const w of rawWords) {
            const k = w.word.trim().toLowerCase();
            const prev = uniqueMap.get(k);
            if (!prev || w.mastery_level < prev.mastery_level) {
              uniqueMap.set(k, w);
            }
          }
          setWords(Array.from(uniqueMap.values()));
          setCards(data.cards || []);
          setQuestions(data.questions || []);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : "تعذر التحميل");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [folderId, isVirtualFolder, isReviewMode, isAllWordsMode, pagesParam]);

  const backHref = isReviewMode
    ? "/review"
    : isAllWordsMode
      ? "/games"
      : isWeakMode
        ? "/weak-words"
        : `/folder/${folderId}${pagesParam ? `?pages=${encodeURIComponent(pagesParam)}` : ""}`;
  const dbFolderId = isVirtualFolder ? null : folderId;

  const gameWords = useMemo(
    () => gameWordsFor(folderId, words, cards, questions),
    [folderId, words, cards, questions]
  );

  const effectiveQuizQuestions = useMemo(
    () =>
      buildSmartQuizQuestions({
        folderId,
        questions,
        words,
        cards,
      }),
    [folderId, questions, words, cards]
  );

  return (
    <AppShell>
      {/* Top Bar */}
      <div className="rafiq-q-head flex items-center justify-center gap-3 mb-6">
        <div className="text-center">
          {foundationArtForFolder(folderId) && (
            <FoundationArt
              art={foundationArtForFolder(folderId)!}
              className="w-36 h-[6.75rem] object-cover rounded-2xl border border-[#E4D9C8] mx-auto mb-2"
            />
          )}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-xs font-bold text-[#5C6370]">{title}</span>
            {activePagesLabel && (
              <span className="px-2 py-0.5 rounded-full bg-[#2457A7]/12 text-[#2457A7] text-[11px] font-extrabold">
                {activePagesLabel}
              </span>
            )}
          </div>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">
            {MODE_TITLES[mode] || "التدريب"}
          </h1>
        </div>
      </div>

      {loading ? (
        <div className="max-w-2xl mx-auto h-72 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : error ? (
        <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-4">
          <div className="font-bold text-lg text-[#C93B3B]">{error}</div>
          <Link href={backHref} className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-block">
            العودة
          </Link>
        </div>
      ) : !gameModeAllowedForSubject(mode, subjectType, isVirtualFolder) ? (
        <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-4">
          <div className="font-bold text-lg text-[#1F242B]">هذه اللعبة متاحة في اللغة الإنجليزية فقط</div>
          <Link href={backHref} className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-block">العودة للدرس</Link>
        </div>
      ) : mode === "flashcards" && gameWords.length > 0 ? (
        <FlashcardsGame words={gameWords} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "vocab-mcq" && gameWords.length >= 2 ? (
        <VocabMcqGame words={gameWords} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "listen-pick" && gameWords.length >= 2 ? (
        <ListenPickGame words={gameWords} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "match-pairs" && gameWords.length >= 2 ? (
        <MatchPairsGame words={gameWords} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "word-catch" && (gameWords.length >= 2 || effectiveQuizQuestions.length >= 2) ? (
        <WordCatchGame words={gameWords} questions={effectiveQuizQuestions} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "memory-flip" && gameWords.length >= 2 ? (
        <MemoryFlipGame words={gameWords} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "sentence-hero" && (gameWords.length >= 2 || effectiveQuizQuestions.length >= 2) ? (
        <SentenceHeroGame words={gameWords} questions={effectiveQuizQuestions} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "spell-builder" && words.length > 0 ? (
        <SpellBuilderGame words={words} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "dictation" && words.length > 0 ? (
        <DictationGame words={words} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "pronounce" && words.length > 0 ? (
        <PronunciationGame words={words} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "subject-quiz" && effectiveQuizQuestions.length > 0 ? (
        <SubjectQuizGame questions={effectiveQuizQuestions} folderId={dbFolderId} backHref={backHref} />
      ) : mode === "concept-cards" && cards.length > 0 ? (
        <ConceptCardsGame cards={cards} folderId={dbFolderId} backHref={backHref} />
      ) : (
        <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-4">
          <div className="font-bold text-lg text-[#1F242B]">
            لا يوجد محتوى كافٍ لتشغيل هذا النشاط حالياً
          </div>
          <Link href={backHref} className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-block">
            العودة للدرس
          </Link>
        </div>
      )}
    </AppShell>
  );
}

export default function PlayPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="max-w-2xl mx-auto h-72 rounded-3xl bg-[#F2EADB] animate-pulse" />
        </AppShell>
      }
    >
      <PlayPageInner />
    </Suspense>
  );
}
