"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Ear,
  FileQuestion,
  FileText,
  FolderOpen,
  Gamepad2,
  Home,
  Keyboard,
  Layers,
  Mic,
  PenLine,
  Printer,
  Puzzle,
  Search,
  Sparkles,
  Volume2,
  Wand2,
  X,
  FilePlus,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { HideBookButton, ShowHiddenToggle } from "@/components/HideBookButton";
import { LessonMediaPlayer } from "@/components/LessonMediaPlayer";
import { LessonSummaryPanel } from "@/components/LessonSummaryPanel";
import { ScienceLabCard } from "@/components/ScienceLabCard";
import { ScienceLabPanel } from "@/components/ScienceLabPanel";
import { SubjectSummaryBulkCard } from "@/components/SubjectSummaryBulkCard";
import { FolderLectures } from "@/components/FolderLectures";
import { FolderSources } from "@/components/FolderSources";
import { FolderYoutube } from "@/components/FolderYoutube";
import { SourceImporter } from "@/components/SourceImporter";
import { CameraPagesUpload } from "@/components/CameraPagesUpload";
import { SUBJECT_META } from "@/components/SubjectBadge";
import { FolderCover } from "@/components/FolderCover";
import { WordCard } from "@/components/WordCard";
import { estimateSmartQuizCount } from "@/lib/quiz-builder";
import { gameWordsFor, gameModeAllowedForSubject } from "@/lib/subject-games";
import {
  computeAvailableFolderTabs,
  DEFAULT_CARDS_BATCH,
  nextVisibleCount,
  resolveInitialFolderTab,
  type FolderTabId,
} from "@/lib/folder-tabs-core";
import { speakEnglish } from "@/lib/tts";
import type {
  Folder,
  FolderPageSummary,
  FolderWithStats,
  LessonMedia,
  LessonSource,
  QuizQuestion,
  StudyCard,
  VocabWord,
} from "@/lib/types";
import { ReportButton } from "@/components/ReportButton";
import { TimesHub } from "@/components/times/TimesHub";
import { foundationArtForFolder, isFoundationMathSubjectId } from "@/lib/foundation";
import { FoundationArt } from "@/components/FoundationArt";
import { NewBadge } from "@/components/NewBadge";
import { isFromSchoolWorld, SCHOOL_WORLD_ROUTE } from "@/lib/school-world";

interface FolderPayload {
  folder: FolderWithStats;
  breadcrumbs: Folder[];
  children: FolderWithStats[];
  words: VocabWord[];
  cards: StudyCard[];
  questions: QuizQuestion[];
  media?: LessonMedia[];
  sources?: LessonSource[];
  canAddSources?: boolean;
  canGenerateAi?: boolean;
  availablePages?: FolderPageSummary[];
  folderNames?: Record<string, string>;
}

function FolderDetailInner() {
  const { settings, authenticated, activeChild } = useApp();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const folderId = params.id;
  const initialPagesParam = (searchParams.get("pages") || "").trim();
  const fromSchoolWorld = isFromSchoolWorld(searchParams.get("from"));

  const [data, setData] = useState<FolderPayload | null>(null);
  const [loadedFolderId, setLoadedFolderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [wordFilter, setWordFilter] = useState<"all" | "weak" | "mastered">("all");
  const [showPages, setShowPages] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [showHiddenKids, setShowHiddenKids] = useState(false);
  const [hiddenOverride, setHiddenOverride] = useState<Record<string, boolean>>({});
  const [showSourceImporter, setShowSourceImporter] = useState(false);
  const [generatingAiQuiz, setGeneratingAiQuiz] = useState(false);
  const [aiQuizStatus, setAiQuizStatus] = useState("");
  const [selectedTabState, setSelectedTabState] = useState<{ folderId: string; tab: FolderTabId } | null>(null);
  const [visibleCardsState, setVisibleCardsState] = useState<{ key: string; count: number }>({
    key: "",
    count: DEFAULT_CARDS_BATCH,
  });
  const [visibleWordsState, setVisibleWordsState] = useState<{ key: string; count: number }>({
    key: "",
    count: DEFAULT_CARDS_BATCH,
  });
  const [selectedPages, setSelectedPages] = useState<number[]>(() =>
    initialPagesParam
      ? initialPagesParam
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0)
          .map((s) => Number(s))
          .filter((n) => Number.isInteger(n) && n >= 0 && n <= 5000)
      : []
  );

  // Folder change resets the local browsing state (was an effect).
  const [prevFolderKey, setPrevFolderKey] = useState(folderId);
  if (prevFolderKey !== folderId) {
    setPrevFolderKey(folderId);
    setShowPages(false);
    setSearchQuery("");
    setAiQuizStatus("");
  }

  // URL-driven state (was two effects on [folderId, searchParams]): the
  // selected pages follow the ?pages= param, and a ?add=1 deep link opens
  // the source importer. Runs on mount too (prev starts null).
  const searchKey = `${folderId}|${searchParams.toString()}`;
  const [prevSearchKey, setPrevSearchKey] = useState<string | null>(null);
  if (prevSearchKey !== searchKey) {
    setPrevSearchKey(searchKey);
    const fromUrl = initialPagesParam
      ? initialPagesParam
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0)
          .map((s) => Number(s))
          .filter((n) => Number.isInteger(n) && n >= 0 && n <= 5000)
      : [];
    setSelectedPages(Array.from(new Set(fromUrl)));
    if (searchParams.get("add") === "1") setShowSourceImporter(true);
  }

  const loadKey = `${folderId}|${refreshNonce}`;
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey);
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey);
    if (loadedFolderId !== folderId) setLoading(true);
  }

  useEffect(() => {
    let active = true;
    fetch(`/api/folders/${folderId}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("لم يتم العثور على المجلد");
        return res.json();
      })
      .then((json) => {
        if (active) {
          setLoadedFolderId(folderId);
          setData(json);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "حدث خطأ");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [folderId, refreshNonce]);

  const availablePages = useMemo<FolderPageSummary[]>(() => {
    if (!data) return [];
    if (Array.isArray(data.availablePages) && data.availablePages.length > 0) {
      return data.availablePages;
    }
    const map = new Map<number | null, FolderPageSummary>();
    const ensure = (p: number | null) => {
      let item = map.get(p);
      if (!item) {
        item = { page: p, words_count: 0, mastered_words_count: 0, cards_count: 0, questions_count: 0 };
        map.set(p, item);
      }
      return item;
    };
    for (const w of data.words) {
      const e = ensure(w.source_page ?? null);
      e.words_count += 1;
      if (w.mastery_level >= 3) e.mastered_words_count += 1;
    }
    for (const c of data.cards) {
      ensure(c.source_page ?? null).cards_count += 1;
    }
    for (const q of data.questions) {
      ensure(q.source_page ?? null).questions_count += 1;
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.page === null && b.page === null) return 0;
      if (a.page === null) return 1;
      if (b.page === null) return -1;
      return a.page - b.page;
    });
  }, [data]);

  const hasNumberedPages = useMemo(
    () => availablePages.some((p) => p.page !== null),
    [availablePages]
  );

  const numberedPagesCount = useMemo(
    () => availablePages.filter((p) => p.page !== null).length,
    [availablePages]
  );

  const searchHits = useMemo(() => {
    const q = searchQuery.trim();
    if (!q || !data) return { words: [] as VocabWord[], cards: [] as StudyCard[] };
    const lower = q.toLowerCase();
    const isNum = /^\d+$/.test(q);
    const numVal = isNum ? Number(q) : -1;

    const matchedWords = data.words
      .filter((w) => {
        if (isNum && w.source_page === numVal) return true;
        return (
          w.word.toLowerCase().includes(lower) ||
          w.meaning_ar.includes(q) ||
          w.phonetic_ar.includes(q)
        );
      })
      .sort((a, b) => {
        const aExact = a.word.toLowerCase() === lower ? 0 : a.word.toLowerCase().startsWith(lower) ? 1 : 2;
        const bExact = b.word.toLowerCase() === lower ? 0 : b.word.toLowerCase().startsWith(lower) ? 1 : 2;
        if (aExact !== bExact) return aExact - bExact;
        return (a.source_page ?? 999999) - (b.source_page ?? 999999);
      })
      .slice(0, 25);

    const matchedCards = data.cards
      .filter((c) => {
        if (isNum && c.source_page === numVal) return true;
        return c.front.toLowerCase().includes(lower) || c.back.toLowerCase().includes(lower);
      })
      .slice(0, 12);

    return { words: matchedWords, cards: matchedCards };
  }, [searchQuery, data]);

  const selectedPageSet = useMemo(() => new Set(selectedPages), [selectedPages]);

  const activeWords = useMemo(() => {
    if (!data) return [];
    if (selectedPages.length === 0) return data.words;
    return data.words.filter((w) => selectedPageSet.has(w.source_page ?? 0));
  }, [data, selectedPages, selectedPageSet]);

  const activeCards = useMemo(() => {
    if (!data) return [];
    if (selectedPages.length === 0) return data.cards;
    return data.cards.filter((c) => selectedPageSet.has(c.source_page ?? 0));
  }, [data, selectedPages, selectedPageSet]);

  const activeQuestions = useMemo(() => {
    if (!data) return [];
    if (selectedPages.length === 0) return data.questions;
    return data.questions.filter((q) => selectedPageSet.has(q.source_page ?? 0));
  }, [data, selectedPages, selectedPageSet]);

  const activeMedia = useMemo(() => {
    const list = data?.media || [];
    if (selectedPages.length === 0) return list;
    return list.filter((m) => m.source_page == null || selectedPageSet.has(m.source_page));
  }, [data, selectedPages, selectedPageSet]);

  const effectiveQuizCount = useMemo(
    () =>
      estimateSmartQuizCount(
        activeQuestions.length,
        activeWords.length,
        activeCards.length
      ),
    [activeQuestions.length, activeWords.length, activeCards.length]
  );

  const handleGenerateAiQuiz = async () => {
    if (!authenticated || generatingAiQuiz) return;
    setGeneratingAiQuiz(true);
    setAiQuizStatus("");
    try {
      const res = await fetch("/api/ai/generate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderId,
          count: 8,
          saveImmediately: true,
          pages: selectedPages.length > 0 ? selectedPages : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiQuizStatus(json.error || "تعذر توليد الأسئلة");
        return;
      }
      const added = Array.isArray(json.questions) ? json.questions.length : 0;
      setAiQuizStatus(`تمت إضافة ${added} أسئلة AI`);
      setRefreshNonce((n) => n + 1);
    } catch {
      setAiQuizStatus("حدث خطأ أثناء توليد الأسئلة");
    } finally {
      setGeneratingAiQuiz(false);
    }
  };

  const pagesQuery = useMemo(
    () => (selectedPages.length > 0 ? `?pages=${selectedPages.join(",")}` : ""),
    [selectedPages]
  );

  const selectedPagesLabel = useMemo(() => {
    if (selectedPages.length === 0) return "";
    if (selectedPages.length === 1) {
      return selectedPages[0] === 0 ? "بدون رقم صفحة" : `صفحة ${selectedPages[0]}`;
    }
    return `صفحات ${selectedPages.map((p) => (p === 0 ? "غير مرقمة" : p)).join("، ")}`;
  }, [selectedPages]);

  const togglePage = (pageNum: number) => {
    setSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b)
    );
  };

  const filteredWords = useMemo(() => {
    if (wordFilter === "weak") {
      return activeWords.filter((w) => w.mastery_level < 3 || w.wrong_count > w.correct_count);
    }
    if (wordFilter === "mastered") {
      return activeWords.filter((w) => w.mastery_level >= 3);
    }
    return activeWords;
  }, [activeWords, wordFilter]);

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-4">
          <div className="h-8 w-56 bg-[#F2EADB] rounded-xl animate-pulse" />
          <div className="h-44 bg-[#F2EADB] rounded-3xl animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-32 bg-[#F2EADB] rounded-2xl animate-pulse" />
            <div className="h-32 bg-[#F2EADB] rounded-2xl animate-pulse" />
          </div>
        </div>
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell>
        <div className="tactile-card rounded-3xl p-8 text-center space-y-4">
          <div className="text-xl font-bold text-[#1F242B]">{error || "المجلد غير موجود"}</div>
          <Link
            href="/"
            className="tactile-btn tactile-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"
          >
            <Home className="w-4 h-4" />
            <span>العودة للرئيسية</span>
          </Link>
        </div>
      </AppShell>
    );
  }

  const { folder, breadcrumbs, children, words, cards, questions, folderNames = {} } = data;
  const meta = SUBJECT_META[folder.subject_type] || SUBJECT_META.other;

  const availableTabs = computeAvailableFolderTabs({
    isUnit: folder.kind === "unit",
    hasChildren: children.length > 0,
    hasWords: words.length > 0,
    hasCards: cards.length > 0,
    hasQuestions: questions.length > 0,
    hasPages: hasNumberedPages,
    hasMedia: activeMedia.length > 0,
    isScienceLeaf: folder.kind === "unit" && children.length === 0 && folder.subject_type === "science",
    canManageMedia: authenticated,
    canAddSources: Boolean(data.canAddSources),
    canUploadLectures: authenticated || Boolean(activeChild?.can_upload_lectures),
    sourcesCount: (data.sources || []).length,
  });
  const defaultTab = resolveInitialFolderTab(availableTabs, {
    addParam: searchParams.get("add") === "1",
    hasPagesParam: initialPagesParam.length > 0,
    tabParam: searchParams.get("tab"),
  });
  const activeTab: FolderTabId | null =
    selectedTabState &&
    selectedTabState.folderId === folderId &&
    availableTabs.includes(selectedTabState.tab)
      ? selectedTabState.tab
      : defaultTab;
  const showTab = (tab: FolderTabId) => availableTabs.length < 2 || activeTab === tab;

  const cardsPaginationKey = `${folderId}:${selectedPages.join(",")}`;
  const wordsPaginationKey = `${folderId}:${selectedPages.join(",")}:${wordFilter}`;
  const visibleCardsCount =
    visibleCardsState.key === cardsPaginationKey ? visibleCardsState.count : DEFAULT_CARDS_BATCH;
  const visibleWordsCount =
    visibleWordsState.key === wordsPaginationKey ? visibleWordsState.count : DEFAULT_CARDS_BATCH;
  const visibleWords = filteredWords.slice(0, visibleWordsCount);
  const visibleCards = activeCards.slice(0, visibleCardsCount);

  const tabGridColsClass =
    availableTabs.length === 4
      ? "grid-cols-4"
      : availableTabs.length === 3
        ? "grid-cols-3"
        : "grid-cols-2";

  const folderTabMeta: Record<
    FolderTabId,
    { shortLabel: string; fullLabel: string; Icon: React.ComponentType<{ className?: string }>; badge?: number }
  > = {
    study: { shortLabel: "الشرح", fullLabel: "الشرح والملخص", Icon: Sparkles },
    practice: { shortLabel: "اختبار", fullLabel: "تدريب واختبار", Icon: Gamepad2 },
    cards: {
      shortLabel: "بطاقات",
      fullLabel: "البطاقات والكلمات",
      Icon: Layers,
      badge: activeCards.length + activeWords.length,
    },
    sources: { shortLabel: "مصادر", fullLabel: "المصادر والمحاضرات", Icon: FilePlus },
  };

  const gamePairCount = gameWordsFor(folder.id, activeWords, activeCards, activeQuestions).length;
  const isEnglishSubject = folder.subject_type === "english";
  const englishGames = [
    {
      mode: "word-catch",
      title: "صياد الكلمات",
      desc: "اصطد البالون الصح قبل ما يطير",
      icon: Sparkles,
      accent: "bg-[#C44A20] text-[#FFFDF9]",
      enabled: gamePairCount >= 2 || effectiveQuizCount >= 2,
      minHint: "تحتاج كلمتين أو سؤالين على الأقل",
    },
    {
      mode: "memory-flip",
      title: "لعبة الذاكرة",
      desc: "اقلب البطاقات وطابق الكلمة بمعناها",
      icon: Layers,
      accent: "bg-[#7A4FB5] text-[#FFFDF9]",
      enabled: gamePairCount >= 2,
      minHint: "تحتاج كلمتين على الأقل",
    },
    {
      mode: "sentence-hero",
      title: "سباق البطل",
      desc: "اختار شخصيتك واسبق المنافس",
      icon: Gamepad2,
      accent: "bg-[#146B5E] text-[#FFFDF9]",
      enabled: gamePairCount >= 2 || effectiveQuizCount >= 2,
      minHint: "تحتاج كلمتين أو سؤالين على الأقل",
    },
    {
      mode: "flashcards",
      title: "بطاقات النطق",
      desc: "اقلب البطاقة واسمع الكلمة",
      icon: BookOpen,
      accent: "bg-[#2457A7] text-[#FFFDF9]",
      enabled: gamePairCount >= 1,
      minHint: "تحتاج كلمة واحدة على الأقل",
    },
    {
      mode: "vocab-mcq",
      title: "اختيار من متعدد",
      desc: "اختر المعنى الصحيح",
      icon: CheckCircle2,
      accent: "bg-[#146B5E] text-[#FFFDF9]",
      enabled: gamePairCount >= 2,
      minHint: "تحتاج كلمتين على الأقل",
    },
    {
      mode: "listen-pick",
      title: "اسمع واختار",
      desc: "استمع للنطق وحدد الكلمة",
      icon: Ear,
      accent: "bg-[#C44A20] text-[#FFFDF9]",
      enabled: gamePairCount >= 2,
      minHint: "تحتاج كلمتين على الأقل",
    },
    {
      mode: "match-pairs",
      title: "لعبة التوصيل",
      desc: "وصّل كل كلمة بمعناها",
      icon: Puzzle,
      accent: "bg-[#9A6B16] text-[#FFFDF9]",
      enabled: gamePairCount >= 2,
      minHint: "تحتاج كلمتين على الأقل",
    },
    {
      mode: "spell-builder",
      title: "رتّب الحروف",
      desc: "كوّن إملاء الكلمة بالحروف",
      icon: Keyboard,
      accent: "bg-[#B85C38] text-[#FFFDF9]",
      enabled: activeWords.length >= 1,
      minHint: "تحتاج كلمة واحدة على الأقل",
    },
    {
      mode: "dictation",
      title: "الإملاء",
      desc: "اسمع الكلمة واكتبها",
      icon: PenLine,
      accent: "bg-[#7A5A12] text-[#FFFDF9]",
      enabled: activeWords.length >= 1,
      minHint: "تحتاج كلمة واحدة على الأقل",
    },
    {
      mode: "pronounce",
      title: "انطق الكلمة",
      desc: "سجّل صوتك وخد نجوم",
      icon: Mic,
      accent: "bg-[#7A4FB5] text-[#FFFDF9]",
      enabled: activeWords.length >= 1,
      minHint: "تحتاج كلمة واحدة على الأقل",
    },
  ];

  return (
    <AppShell>
      {/* Breadcrumbs */}
      {fromSchoolWorld && (
        <div className="mb-3">
          <Link
            href={SCHOOL_WORLD_ROUTE}
            data-testid="back-to-school-world"
            className="tactile-btn tactile-btn-teal min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2"
          >
            <span>ارجع لعالم المدرسة</span>
            <ArrowLeft className="w-4 h-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      )}
      <nav aria-label="مسار المجلد" className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#5C6370] mb-4">
        <Link href="/" className="hover:text-[#1F242B] inline-flex items-center gap-1">
          <Home className="w-3.5 h-3.5" />
          <span>الرئيسية</span>
        </Link>
        {breadcrumbs.map((crumb, idx) => (
          <React.Fragment key={crumb.id}>
            <ChevronLeft className="w-4 h-4 text-[#B5A996]" />
            {idx === breadcrumbs.length - 1 ? (
              <span className="text-[#1F242B] font-bold">{crumb.name}</span>
            ) : (
              <Link href={`/folder/${crumb.id}`} className="inline-flex items-center min-h-[36px] hover:text-[#1F242B]">
                {crumb.name}
              </Link>
            )}
          </React.Fragment>
        ))}
      </nav>

      {/* Folder Hero Header */}
      <section className="tactile-card rounded-3xl p-5 sm:p-7 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <FolderCover folder={folder} variant="hero" />
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${meta.bgSoft} ${meta.textColor}`}>
                {meta.label}
              </span>
              {folder.grade_level && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F2EADB] text-[#5C6370]">
                  {folder.grade_level}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
              {folder.name}
              {folder.id === "foundation-english-paragraph-writing" && <NewBadge featureId="paragraph-writing" />}
            </h1>
            {folder.description && (
              <p className="text-sm text-[#5C6370] mt-1">{folder.description}</p>
            )}
          </div>
        </div>

        {foundationArtForFolder(folder.id) && (
          <FoundationArt
            art={foundationArtForFolder(folder.id)!}
            className="w-full max-w-xs sm:w-64 h-auto rounded-2xl border border-[#E4D9C8] shrink-0 mx-auto md:mx-0"
          />
        )}

        {/* Summary Counters & Quick Launch */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(effectiveQuizCount > 0 || activeWords.length >= 2) && (
            <Link
              href={
                effectiveQuizCount > 0
                  ? `/play/${folder.id}/subject-quiz${pagesQuery}`
                  : `/play/${folder.id}/vocab-mcq${pagesQuery}`
              }
              className="tactile-btn tactile-btn-primary min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <FileQuestion className="w-4 h-4" />
              <span>ابدأ الاختبار</span>
            </Link>
          )}
          {(activeCards.length > 0 || activeWords.length >= 1) && (
            <Link
              href={
                activeCards.length > 0
                  ? `/play/${folder.id}/concept-cards${pagesQuery}`
                  : `/play/${folder.id}/flashcards${pagesQuery}`
              }
              className="tactile-btn tactile-btn-teal min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <BookOpen className="w-4 h-4" />
              <span>بطاقات المراجعة</span>
            </Link>
          )}
          {authenticated && activeWords.length > 0 && (
            <Link
              href={`/worksheet/${folder.id}${pagesQuery}`}
              className="tactile-btn tactile-btn-soft px-3.5 py-2.5 rounded-2xl text-xs font-bold text-[#2457A7] inline-flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>ورقة عمل للطباعة</span>
            </Link>
          )}
          {activeWords.length > 0 && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-center">
              <div className="text-lg font-extrabold text-[#2457A7]">{activeWords.length}</div>
              <div className="text-[11px] font-bold text-[#5C6370]">
                {selectedPages.length > 0 ? "كلمة محددة" : "كلمة"}
              </div>
            </div>
          )}
          {activeCards.length > 0 && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-center">
              <div className="text-lg font-extrabold text-[#146B5E]">{activeCards.length}</div>
              <div className="text-[11px] font-bold text-[#5C6370]">بطاقة</div>
            </div>
          )}
          {activeQuestions.length > 0 && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-center">
              <div className="text-lg font-extrabold text-[#C44A20]">{activeQuestions.length}</div>
              <div className="text-[11px] font-bold text-[#5C6370]">سؤال</div>
            </div>
          )}
        </div>
      </section>

      {/* Science / Bulk / Times banners kept visible above tabs for subject folders */}
      {folder.kind === "subject" && folder.subject_type === "science" && (
        <ScienceLabCard folderId={folder.id} />
      )}
      {folder.kind === "subject" && authenticated && (
        <SubjectSummaryBulkCard folderId={folder.id} />
      )}

      {/* Master-detail wrapper (app shell, 2026-12-18): from 1024px up
          the sub-folders list becomes a sticky side column and the
          tabbed content takes the main column (app-shell.css). Below
          that width everything stacks exactly as before. */}
      <div className="rafiq-folder-layout">
      {/* Sub-folders (units inside a subject, or lessons inside a unit) — shown right under the header above tabs */}
      {children.length > 0 && (
        <section className="rafiq-folder-side mb-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2"><FolderOpen className="w-6 h-6 text-[#C44A20]" aria-hidden="true" /> الدروس والمجلدات الفرعية</h2>
            <ShowHiddenToggle
              count={children.filter((c) => !c.archived && (hiddenOverride[c.id] ?? c.hidden)).length}
              showing={showHiddenKids}
              onToggle={() => setShowHiddenKids((v) => !v)}
            />
          </div>
          {/* lg: عمودين بس — 3 أعمدة عند 1024 كانت بتزنق عنوان الوحدة
              في 59px فينزل كلمة كلمة (فحص التصميم 2026-12-17) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {children
              .filter((c) => !c.archived && (showHiddenKids || !(hiddenOverride[c.id] ?? c.hidden)))
              .map((child) => {
              const isHidden = Boolean(hiddenOverride[child.id] ?? child.hidden);
              return (
                <div key={child.id} className={`relative ${isHidden ? "opacity-60" : ""}`}>
                <HideBookButton
                  folderId={child.id}
                  hidden={isHidden}
                  childId={activeChild?.id}
                  onChange={(h) => setHiddenOverride((prev) => ({ ...prev, [child.id]: h }))}
                  className="absolute top-1/2 -translate-y-1/2 left-10 z-10"
                />
                <Link
                  href={`/folder/${child.id}`}
                  className="tactile-card tactile-card-interactive rounded-2xl p-3 pl-24 sm:p-4 sm:pl-28 flex items-center justify-between gap-2 sm:gap-3 group h-full"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {foundationArtForFolder(child.id) ? (
                      <FoundationArt
                        art={foundationArtForFolder(child.id)!}
                        className="w-14 h-14 sm:w-24 sm:h-[4.5rem] object-cover rounded-xl border border-[#E4D9C8] shrink-0"
                      />
                    ) : (
                      <FolderCover folder={child} variant="small" />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-base text-[#1F242B] group-hover:text-[#C44A20] flex flex-wrap items-center gap-1.5">
                        <span className="min-w-0 leading-snug">{child.name}</span>
                        {child.id === "foundation-english-paragraph-writing" && <NewBadge featureId="paragraph-writing" />}
                      </div>
                      <div className="text-xs text-[#5C6370] mt-0.5">
                        {child.words_count > 0 && `${child.words_count} كلمة `}
                        {child.cards_count > 0 && `${child.cards_count} بطاقة `}
                        {child.questions_count > 0 && `• ${child.questions_count} سؤال`}
                        {child.words_count === 0 &&
                          child.cards_count === 0 &&
                          child.questions_count === 0 &&
                          "مجلد فارغ"}
                      </div>
                    </div>
                  </div>
                  <ArrowLeft className="w-4 h-4 text-[#5C6370] group-hover:text-[#C44A20] shrink-0" />
                </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Times tables entry point moved here from the home page; routes, API
          and tt_* progress are unchanged, eligibility stays primary/prep. */}
      {isFoundationMathSubjectId(folder.id) && <TimesHub />}

      {/* Responsive Folder Tabs Bar (Mobile / iPad / Desktop) */}
      {availableTabs.length >= 2 && (
        <div className="mb-6">
          <div
            role="tablist"
            aria-label="أقسام الصفحة"
            className={`grid ${tabGridColsClass} gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8]`}
          >
            {availableTabs.map((tabId) => {
              const info = folderTabMeta[tabId];
              const Icon = info.Icon;
              const isSelected = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`folder-tab-${tabId}`}
                  onClick={() => setSelectedTabState({ folderId, tab: tabId })}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-[52px] sm:min-h-[48px] px-1.5 sm:px-3 py-2 rounded-xl font-extrabold transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs border border-[#E4D9C8]"
                      : "text-[#5C6370] hover:text-[#1F242B] hover:bg-[#FFFDF9]/50"
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isSelected ? "text-[#C44A20]" : ""}`} aria-hidden="true" />
                  <span className="text-[11px] sm:hidden leading-tight text-center">{info.shortLabel}</span>
                  <span className="hidden sm:inline text-xs md:text-sm leading-tight truncate">{info.fullLabel}</span>
                  {info.badge != null && info.badge > 0 && (
                    <span
                      className={`hidden md:inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                        isSelected ? "bg-[#C44A20]/12 text-[#C44A20]" : "bg-[#E4D9C8]/80 text-[#5C6370]"
                      }`}
                    >
                      {info.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: Study (Lesson Summary + Science Lab + Podcasts/Videos) */}
      {showTab("study") && (
        <>
          {/* AI explanatory summary of the lesson (every subject), above cards and questions */}
          {folder.kind === "unit" &&
            (children.length === 0 || words.length > 0 || cards.length > 0 || questions.length > 0) && (
              <LessonSummaryPanel folderId={folder.id} />
            )}
          {folder.kind === "unit" && children.length === 0 && folder.subject_type === "science" && (
            <ScienceLabPanel folderId={folder.id} />
          )}
          {/* Audio & Video Lesson Explanations (NotebookLM + AI Podcast) */}
          {(activeMedia.length > 0 || authenticated) && (
            <LessonMediaPlayer
              folderId={folder.id}
              media={activeMedia}
              selectedPages={selectedPages}
              canManage={authenticated}
              onMediaChanged={() => setRefreshNonce((n) => n + 1)}
            />
          )}
        </>
      )}

      {/* Quick Word/Concept Search inside Folder (Cards tab) */}
      {showTab("cards") && selectedPages.length > 0 && (
        <div className="mb-4 p-3.5 rounded-2xl bg-[#2457A7]/8 border border-[#2457A7]/30 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs sm:text-sm font-extrabold text-[#1F242B]">
            التصفية مفعّلة على: {selectedPagesLabel}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {effectiveQuizCount > 0 && (
              <Link
                href={`/play/${folder.id}/subject-quiz${pagesQuery}`}
                className="tactile-btn tactile-btn-primary px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1"
              >
                <FileQuestion className="w-3.5 h-3.5" />
                <span>ابدأ الاختبار</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setSelectedPages([])}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#C93B3B]/10 text-[#C93B3B] hover:bg-[#C93B3B]/20 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>مسح التحديد</span>
            </button>
          </div>
        </div>
      )}

      {showTab("cards") && (words.length > 0 || cards.length > 0) && (
        <section className="mb-6 tactile-card rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#5C6370] absolute right-4 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالكلمة (إنجليزي أو عربي) أو برقم الصفحة لمعرفة مكانها والانتقال لها فوراً..."
              className="w-full pr-11 pl-10 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] placeholder:text-[#8B8172] outline-none focus:border-[#2457A7]"
            />
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="مسح البحث"
                className="absolute left-3 p-1 rounded-lg text-[#5C6370] hover:text-[#1F242B] hover:bg-[#E4D9C8]/50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {searchQuery.trim() && (
            <div className="space-y-2 max-h-80 overflow-y-auto pt-1">
              {searchHits.words.length === 0 && searchHits.cards.length === 0 ? (
                <div className="text-center py-4 text-xs sm:text-sm font-bold text-[#5C6370]">
                  لا توجد نتائج مطابقة لـ &quot;{searchQuery.trim()}&quot; داخل هذا المجلد
                </div>
              ) : (
                <>
                  {searchHits.words.map((w) => {
                    const unitName = folderNames[w.folder_id];
                    const inSubUnit = w.folder_id !== folder.id && unitName;
                    return (
                      <div
                        key={w.id}
                        className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => speakEnglish(w.word, { accent: settings.ttsAccent })}
                            aria-label={`نطق ${w.word}`}
                            className="w-9 h-9 rounded-xl bg-[#2457A7]/12 text-[#2457A7] hover:bg-[#2457A7] hover:text-[#FFFDF9] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-english font-extrabold text-base text-[#1F242B]" dir="ltr">
                                {w.word}
                              </span>
                              <span className="text-[#B5A996]">—</span>
                              <span className="text-sm font-bold text-[#146B5E]">{w.meaning_ar}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {w.source_page != null ? (
                                <span className="px-2 py-0.5 rounded-full bg-[#2457A7] text-[#FFFDF9] text-[11px] font-extrabold">
                                  صفحة {w.source_page}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-[#E4D9C8] text-[#5C6370] text-[11px] font-bold">
                                  بدون رقم صفحة
                                </span>
                              )}
                              {inSubUnit && (
                                <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#5C6370] text-[11px] font-bold truncate max-w-[220px]">
                                  {unitName}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {w.source_page != null && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPages([w.source_page as number]);
                                setSearchQuery("");
                              }}
                              className="px-3 py-1.5 rounded-xl bg-[#2457A7]/12 text-[#2457A7] hover:bg-[#2457A7] hover:text-[#FFFDF9] text-xs font-extrabold cursor-pointer transition-colors"
                            >
                              تحديد ص {w.source_page}
                            </button>
                          )}
                          {inSubUnit && (
                            <Link
                              href={`/folder/${w.folder_id}${w.source_page != null ? `?pages=${w.source_page}` : ""}`}
                              className="px-3 py-1.5 rounded-xl bg-[#146B5E] text-[#FFFDF9] text-xs font-extrabold inline-flex items-center gap-1"
                            >
                              <span>فتح الوحدة{w.source_page != null ? ` ص ${w.source_page}` : ""}</span>
                              <ArrowLeft className="w-3 h-3" />
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {searchHits.cards.map((c) => {
                    const unitName = folderNames[c.folder_id];
                    const inSubUnit = c.folder_id !== folder.id && unitName;
                    return (
                      <div
                        key={c.id}
                        className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[#1F242B] truncate">{c.front}</div>
                          <div className="text-xs text-[#146B5E] font-medium truncate mt-0.5">{c.back}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {c.source_page != null && (
                              <span className="px-2 py-0.5 rounded-full bg-[#2457A7] text-[#FFFDF9] text-[11px] font-extrabold">
                                صفحة {c.source_page}
                              </span>
                            )}
                            {inSubUnit && (
                              <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#5C6370] text-[11px] font-bold">
                                {unitName}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {c.source_page != null && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPages([c.source_page as number]);
                                setSearchQuery("");
                              }}
                              className="px-3 py-1.5 rounded-xl bg-[#2457A7]/12 text-[#2457A7] hover:bg-[#2457A7] hover:text-[#FFFDF9] text-xs font-extrabold cursor-pointer transition-colors"
                            >
                              تحديد ص {c.source_page}
                            </button>
                          )}
                          {inSubUnit && (
                            <Link
                              href={`/folder/${c.folder_id}${c.source_page != null ? `?pages=${c.source_page}` : ""}`}
                              className="px-3 py-1.5 rounded-xl bg-[#146B5E] text-[#FFFDF9] text-xs font-extrabold inline-flex items-center gap-1"
                            >
                              <span>فتح الوحدة{c.source_page != null ? ` ص ${c.source_page}` : ""}</span>
                              <ArrowLeft className="w-3 h-3" />
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* Page-by-Page Breakdown & Multi-Select Section (Practice tab) */}
      {showTab("practice") && hasNumberedPages && (
        <section className="mb-8 tactile-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#2457A7]" />
                <span>تقسيم الصفحات داخل الوحدة ({numberedPagesCount} صفحة)</span>
              </h2>
              <p className="text-xs text-[#5C6370] mt-0.5">
                افتح القائمة لاختيار صفحة محددة للتسميع أو عدة صفحات معاً
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedPages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedPages([])}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-[#C93B3B]/10 text-[#C93B3B] hover:bg-[#C93B3B]/20 inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>كل الوحدة (مسح التحديد)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPages((v) => !v)}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showPages
                    ? "bg-[#1F242B] text-[#FFFDF9]"
                    : "bg-[#2457A7] text-[#FFFDF9] hover:bg-[#1C478A]"
                }`}
              >
                {showPages ? (
                  <>
                    <ChevronUp className="w-4 h-4" />
                    <span>إخفاء الصفحات</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4" />
                    <span>عرض الصفحات ({numberedPagesCount})</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {showPages && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 max-h-72 overflow-y-auto p-1">
              {availablePages.map((p) => {
                const pageVal = p.page ?? 0;
                const isSelected = selectedPageSet.has(pageVal);
                const pct =
                  p.words_count > 0
                    ? Math.round((p.mastered_words_count / p.words_count) * 100)
                    : 0;

                return (
                  <button
                    key={String(pageVal)}
                    type="button"
                    onClick={() => togglePage(pageVal)}
                    className={`rounded-2xl p-3 text-right border-2 transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                      isSelected
                        ? "bg-[#2457A7]/10 border-[#2457A7] shadow-xs"
                        : "bg-[#FAF6EE] border-[#E4D9C8] hover:border-[#2457A7]/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-extrabold text-sm text-[#1F242B]">
                        {p.page !== null ? `صفحة ${p.page}` : "بدون رقم صفحة"}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          isSelected
                            ? "bg-[#2457A7] text-[#FFFDF9]"
                            : "bg-[#E4D9C8]/70 text-transparent"
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <div className="text-[11px] font-bold text-[#5C6370] leading-snug">
                      {p.words_count > 0 && <span>{p.words_count} كلمة </span>}
                      {p.cards_count > 0 && <span>• {p.cards_count} بطاقة </span>}
                      {p.questions_count > 0 && <span>• {p.questions_count} سؤال</span>}
                    </div>

                    {p.words_count > 0 && (
                      <div className="space-y-1">
                        <div className="h-1.5 rounded-full bg-[#E4D9C8] overflow-hidden">
                          <div
                            className="h-full bg-[#146B5E] rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="text-[10px] font-bold text-[#146B5E]">
                          حُفظ {p.mastered_words_count} / {p.words_count}
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {selectedPages.length > 0 && (
            <div className="p-4 rounded-2xl bg-[#2457A7]/8 border border-[#2457A7]/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-[#1F242B]">
                  المحدد للمذاكرة والتسميع: {selectedPagesLabel}
                </div>
                <div className="text-xs font-bold text-[#5C6370] mt-0.5">
                  {activeWords.length > 0 && `${activeWords.length} كلمة `}
                  {activeCards.length > 0 && `• ${activeCards.length} بطاقة `}
                  {activeQuestions.length > 0 && `• ${activeQuestions.length} سؤال`}
                  {activeWords.length === 0 &&
                    activeCards.length === 0 &&
                    activeQuestions.length === 0 &&
                    "لا يوجد محتوى في الصفحات المحددة"}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeWords.length >= 1 && (
                  <Link
                    href={`/play/${folder.id}/flashcards${pagesQuery}`}
                    className="tactile-btn tactile-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>بطاقات التسميع</span>
                  </Link>
                )}
                {activeWords.length >= 2 && (
                  <Link
                    href={`/play/${folder.id}/vocab-mcq${pagesQuery}`}
                    className="tactile-btn tactile-btn-teal px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>اختبار اختياري</span>
                  </Link>
                )}
                {activeWords.length >= 1 && (
                  <Link
                    href={`/play/${folder.id}/spell-builder${pagesQuery}`}
                    className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    <span>إملاء وحروف</span>
                  </Link>
                )}
                {isEnglishSubject && activeWords.length >= 2 && (
                  <Link
                    href={`/play/${folder.id}/listen-pick${pagesQuery}`}
                    className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Ear className="w-3.5 h-3.5" />
                    <span>اسمع واختار</span>
                  </Link>
                )}
                {activeCards.length > 0 && (
                  <Link
                    href={`/play/${folder.id}/concept-cards${pagesQuery}`}
                    className="tactile-btn tactile-btn-teal px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{folder.subject_type === "english" ? "قواعد الصفحات" : "بطاقات الصفحات"}</span>
                  </Link>
                )}
                {effectiveQuizCount > 0 && (
                  <Link
                    href={`/play/${folder.id}/subject-quiz${pagesQuery}`}
                    className="tactile-btn tactile-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <FileQuestion className="w-3.5 h-3.5" />
                    <span>اختبار الصفحات ({effectiveQuizCount})</span>
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* English & Interactive Games Launcher (Practice tab) */}
      {showTab("practice") &&
        (gamePairCount > 0 || effectiveQuizCount > 0) && (
        <section className="mb-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-[#C44A20]" />
              <span>{isEnglishSubject ? "ألعاب اللغة الإنجليزية التفاعلية" : "ألعاب تفاعلية بمحتوى الدرس"}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {selectedPages.length > 0 ? (
                <span className="text-xs font-bold text-[#2457A7] bg-[#2457A7]/10 px-3 py-1 rounded-full">
                  على {selectedPagesLabel} ({activeWords.length} كلمة)
                </span>
              ) : (
                children.length > 0 && words.length > 0 && (
                  <span className="text-xs font-bold text-[#146B5E] bg-[#146B5E]/10 px-3 py-1 rounded-full">
                    مراجعة شاملة لكل الدروس ({words.length} كلمة)
                  </span>
                )
              )}
              <Link href="/games" className="text-xs font-extrabold text-[#7A4FB5] bg-[#7A4FB5]/10 px-3 py-1 rounded-full hover:bg-[#7A4FB5]/20 inline-flex items-center gap-1">
                <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>صالة الألعاب والشخصيات</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {englishGames.filter((g) => gameModeAllowedForSubject(g.mode, folder.subject_type)).map((g) => {
              const Icon = g.icon;
              if (!g.enabled) {
                return (
                  <div
                    key={g.mode}
                    className="rounded-2xl p-4 bg-[#F2EADB]/60 border border-[#E4D9C8] opacity-55 flex flex-col gap-2"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#D9CEBC] text-[#5C6370] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="font-bold text-sm text-[#1F242B]">{g.title}</div>
                    <div className="text-[11px] text-[#5C6370]">{g.minHint}</div>
                  </div>
                );
              }
              return (
                <Link
                  key={g.mode}
                  href={`/play/${folder.id}/${g.mode}${pagesQuery}`}
                  className="tactile-card tactile-card-interactive rounded-2xl p-4 flex flex-col gap-2.5 group"
                >
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${g.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-extrabold text-sm sm:text-base text-[#1F242B] group-hover:text-[#C44A20]">
                      {g.title}
                    </div>
                    <div className="text-xs text-[#5C6370] mt-0.5">{g.desc}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 4: Sources & Audio Lectures */}
      {showTab("sources") && (
        <>
          <FolderLectures folderId={folder.id} canUpload={authenticated || Boolean(activeChild?.can_upload_lectures)} />

          {Boolean(data.canAddSources) && (
            <section className="mb-8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#C44A20]" />
                  <span>أضف مصدر للدرس</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setShowSourceImporter((v) => !v)}
                  className="tactile-btn tactile-btn-primary min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-2"
                >
                  {showSourceImporter ? <><X className="w-4 h-4" aria-hidden="true" /> إخفاء نموذج الإضافة</> : <><FilePlus className="w-4 h-4" aria-hidden="true" /> PDF أو صور أو نص</>}
                </button>
              </div>
              <CameraPagesUpload
                folders={[folder, ...(data.children || [])].map((f) => ({
                  id: f.id,
                  label: f.id === folder.id ? folder.name : `${folder.name} › ${f.name}`,
                }))}
                defaultFolderId={folder.id}
                defaultOtherSources={folder.kind !== "grade"}
                canGenerate={Boolean(data.canGenerateAi)}
                onSaved={async () => setRefreshNonce((n) => n + 1)}
              />
              {showSourceImporter && (
                <div className="tactile-card rounded-3xl p-5 sm:p-6">
                  <SourceImporter
                    folder={folder}
                    defaultOtherSources={folder.kind !== "grade"}
                    onSaved={async () => {
                      setRefreshNonce((n) => n + 1);
                    }}
                  />
                </div>
              )}
            </section>
          )}

          {Boolean(data.canAddSources) && (
            <FolderYoutube folderId={folder.id} onSourceAdded={async () => setRefreshNonce((n) => n + 1)} />
          )}

          <FolderSources
            sources={data.sources || []}
            canGenerate={Boolean(data.canGenerateAi)}
            onChanged={async () => setRefreshNonce((n) => n + 1)}
          />
        </>
      )}

      {/* Subject Study Cards & Quiz Actions (Practice tab) */}
      {showTab("practice") && (activeCards.length > 0 || effectiveQuizCount > 0) && (
        <section className="mb-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#146B5E]" />
              <span>
                المراجعة والاختبار التفاعلي
                {selectedPages.length > 0 ? ` (${selectedPagesLabel})` : ""}
              </span>
            </h2>

            {(authenticated || data.canGenerateAi) && (
              <div className="flex items-center gap-2">
                {aiQuizStatus && (
                  <span className="text-xs font-bold text-[#146B5E] bg-[#146B5E]/10 px-2.5 py-1 rounded-lg">
                    {aiQuizStatus}
                  </span>
                )}
                <button
                  type="button"
                  disabled={generatingAiQuiz}
                  onClick={handleGenerateAiQuiz}
                  className="tactile-btn tactile-btn-teal min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{generatingAiQuiz ? "جاري التوليد..." : "+8 أسئلة AI"}</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {activeCards.length > 0 && (
              <Link
                href={`/play/${folder.id}/concept-cards${pagesQuery}`}
                className="tactile-card tactile-card-interactive rounded-2xl p-5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#146B5E] text-[#FFFDF9] flex items-center justify-center">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-extrabold text-lg text-[#1F242B]">
                      {folder.subject_type === "english"
                        ? "شرح القواعد والأزمنة والملاحظات"
                        : "بطاقات تلخيص المفاهيم"}
                    </div>
                    <div className="text-xs sm:text-sm text-[#5C6370]">
                      {folder.subject_type === "english"
                        ? `راجع ${activeCards.length} بطاقة قواعد وتعليمات الدرس`
                        : `راجع ${activeCards.length} بطاقة سؤال وجواب قبل الاختبار`}
                    </div>
                  </div>
                </div>
                <ArrowLeft className="w-5 h-5 text-[#146B5E]" />
              </Link>
            )}

            {effectiveQuizCount > 0 && (
              <Link
                href={`/play/${folder.id}/subject-quiz${pagesQuery}`}
                className="tactile-card tactile-card-interactive rounded-2xl p-5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center">
                    <FileQuestion className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-extrabold text-lg text-[#1F242B]">
                      {selectedPages.length > 0 ? "اختبار الصفحات المحددة" : "ابدأ الاختبار الشامل"}
                    </div>
                    <div className="text-xs sm:text-sm text-[#5C6370]">
                      {activeQuestions.length >= effectiveQuizCount
                        ? `${activeQuestions.length} سؤال متنوع (اختيارات + صح/خطأ + أكمل)`
                        : activeQuestions.length > 0
                          ? `${effectiveQuizCount} سؤال متنوع (${activeQuestions.length} AI + ${effectiveQuizCount - activeQuestions.length} تلقائي من المحتوى)`
                          : `${effectiveQuizCount} سؤال متنوع تلقائي (اختيارات + صح/خطأ + أكمل)`}
                    </div>
                  </div>
                </div>
                <ArrowLeft className="w-5 h-5 text-[#C44A20]" />
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Interactive English Word Wall (Cards tab, paginated) */}
      {showTab("cards") && activeWords.length > 0 && (
        <section className="mb-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
                <Volume2 className="w-6 h-6 text-[#2457A7] shrink-0" aria-hidden="true" />
                قاموس الدرس الناطق
                {selectedPages.length > 0 ? ` — ${selectedPagesLabel}` : ""}
              </h2>
              <p className="text-xs sm:text-sm text-[#5C6370]">
                اضغط على أي كلمة أو رمز السماعة لتسمع النطق الصحيح فوراً
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 bg-[#F2EADB] p-1 rounded-xl border border-[#E4D9C8] max-w-full">
              {[
                { key: "all", label: `الكل (${activeWords.length})`, Icon: Layers },
                { key: "weak", label: "تحتاج مراجعة", Icon: Sparkles },
                { key: "mastered", label: "محفوظة", Icon: CheckCircle2 },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setWordFilter(tab.key as "all" | "weak" | "mastered")}
                  aria-pressed={wordFilter === tab.key}
                  className={`px-2 sm:px-3 min-h-[44px] rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    wordFilter === tab.key
                      ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs"
                      : "text-[#5C6370] hover:text-[#1F242B]"
                  }`}
                >
                  <tab.Icon className="hidden min-[400px]:block w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleWords.map((w) => (
              <WordCard key={w.id} word={w} />
            ))}
          </div>

          {filteredWords.length > visibleWords.length && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <span className="w-full text-center text-xs font-bold text-[#5C6370]">
                عرض {visibleWords.length} من {filteredWords.length} كلمة
              </span>
              <button
                type="button"
                onClick={() =>
                  setVisibleWordsState({
                    key: wordsPaginationKey,
                    count: nextVisibleCount(visibleWordsCount, filteredWords.length),
                  })
                }
                className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                عرض المزيد (+{DEFAULT_CARDS_BATCH})
              </button>
              <button
                type="button"
                onClick={() =>
                  setVisibleWordsState({ key: wordsPaginationKey, count: filteredWords.length })
                }
                className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                عرض الكل ({filteredWords.length})
              </button>
            </div>
          )}
        </section>
      )}

      {/* Concept / Grammar Cards Preview (Cards tab, paginated) */}
      {showTab("cards") && activeCards.length > 0 && (
        <section className="mb-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
              <Layers className="w-6 h-6 text-[#146B5E] shrink-0" aria-hidden="true" />
              {folder.subject_type === "english"
                ? "ملخص القواعد والأزمنة وملاحظات الدرس"
                : "ملخص أهم نقاط الدرس"}
              {selectedPages.length > 0 ? ` — ${selectedPagesLabel}` : ""}
            </h2>
            {activeCards.length > DEFAULT_CARDS_BATCH && (
              <span className="text-xs font-bold text-[#5C6370] bg-[#F2EADB] px-3 py-1 rounded-full">
                عرض {visibleCards.length} من {activeCards.length} بطاقة
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {visibleCards.map((card) => (
              <div key={card.id} className="tactile-card rounded-2xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-base text-[#1F242B]">{card.front}</div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {card.source_page != null && (
                      <span className="px-2 py-0.5 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-[11px] font-extrabold shrink-0">
                        ص {card.source_page}
                      </span>
                    )}
                    <ReportButton itemType="card" itemId={card.id} />
                  </div>
                </div>
                <p className="text-sm text-[#146B5E] font-medium leading-relaxed">{card.back}</p>
                {card.hint && (
                  <div className="text-xs text-[#5C6370] bg-[#F2EADB]/70 px-2.5 py-1 rounded-lg inline-block">
                    تلميح: {card.hint}
                  </div>
                )}
              </div>
            ))}
          </div>

          {activeCards.length > visibleCards.length && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() =>
                  setVisibleCardsState({
                    key: cardsPaginationKey,
                    count: nextVisibleCount(visibleCardsCount, activeCards.length),
                  })
                }
                data-testid="cards-show-more"
                className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                عرض المزيد (+{DEFAULT_CARDS_BATCH})
              </button>
              <button
                type="button"
                onClick={() =>
                  setVisibleCardsState({ key: cardsPaginationKey, count: activeCards.length })
                }
                data-testid="cards-show-all"
                className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                عرض الكل ({activeCards.length})
              </button>
            </div>
          )}
        </section>
      )}

      {/* Empty State */}
      {children.length === 0 && words.length === 0 && cards.length === 0 && questions.length === 0 && (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <FolderOpen className="w-10 h-10 text-[#5C6370] mx-auto" />
          <div className="font-bold text-lg text-[#1F242B]">هذا المجلد جاهز لإضافة المحتوى</div>
          {data.canAddSources || authenticated ? (
            <>
              <p className="text-sm text-[#5C6370]">
                ارفع كتاب PDF أو صور صفحات أو اكتب الكلمات مباشرة لتجهيز الألعاب والاختبارات.
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowSourceImporter(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="tactile-btn tactile-btn-primary inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
              >
                <FilePlus className="w-4 h-4" aria-hidden="true" />
                <span>إضافة محتوى الآن</span>
              </button>
            </>
          ) : (
            <p className="text-sm text-[#5C6370]">
              اطلب من ولي الأمر يضيف المصادر أو يفتح لك صلاحية الإضافة من «إدارة الأطفال».
            </p>
          )}
        </div>
      )}
      </div>
    </AppShell>
  );
}

export default function FolderDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="space-y-4">
            <div className="h-8 w-56 bg-[#F2EADB] rounded-xl animate-pulse" />
            <div className="h-44 bg-[#F2EADB] rounded-3xl animate-pulse" />
          </div>
        </AppShell>
      }
    >
      <FolderDetailInner />
    </Suspense>
  );
}
