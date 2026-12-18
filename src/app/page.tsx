"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  FilePlus,
  Lock,
  Search,
  Sparkles,
  Trophy,
  Volume2,
  X,
  Blocks,
  GraduationCap,
  Library,
  LibraryBig,
  BookOpenCheck,
} from "lucide-react";
import dynamic from "next/dynamic";
import { AppShell } from "@/components/AppShell";

// Heavy below-the-fold cards load after the main shell, not with it.
const ParentQuizzesCard = dynamic(() => import("@/components/ParentQuizzesCard").then((m) => m.ParentQuizzesCard));
const CertificatesCard = dynamic(() => import("@/components/CertificatesCard").then((m) => m.CertificatesCard));
const GamificationPanel = dynamic(() => import("@/components/GamificationPanel").then((m) => m.GamificationPanel));
const LevelsMapCard = dynamic(() => import("@/components/LevelsMapCard").then((m) => m.LevelsMapCard));
const KgHomeCard = dynamic(() => import("@/components/KgHomeCard").then((m) => m.KgHomeCard));
const SourceImporter = dynamic(() => import("@/components/SourceImporter").then((m) => m.SourceImporter));
const CameraPagesUpload = dynamic(() => import("@/components/CameraPagesUpload").then((m) => m.CameraPagesUpload));
import { MyStudyHome } from "@/components/MyStudyHome";
import { RafiqState } from "@/components/RafiqState";
import { HideBookButton, ShowHiddenToggle } from "@/components/HideBookButton";
import { useApp } from "@/components/AppProvider";
import { SUBJECT_META } from "@/components/SubjectBadge";
import { FolderCover } from "@/components/FolderCover";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";
import { isKgGrade } from "@/lib/grades";
import { groupByTerm, normalizeTerm, TERM_BADGES } from "@/lib/term-core";
import { speakEnglish } from "@/lib/tts";
import type { FolderWithStats, StudyCard, SubjectType, VocabWord } from "@/lib/types";

interface GlobalWordHit extends VocabWord {
  folder_name: string;
  parent_folder_name: string | null;
  subject_type: SubjectType;
}

interface GlobalCardHit extends StudyCard {
  folder_name: string;
  parent_folder_name: string | null;
  subject_type: SubjectType;
}

export default function HomePage() {
  const { settings, authenticated, studentAuthenticated, stats, childrenList, activeChild, selectChild } = useApp();
  const [folders, setFolders] = useState<FolderWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGradeId, setSelectedGradeId] = useState<string | null>(null);
  const [globalQuery, setGlobalQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [wordHits, setWordHits] = useState<GlobalWordHit[]>([]);
  const [cardHits, setCardHits] = useState<GlobalCardHit[]>([]);
  const [foldersNonce, setFoldersNonce] = useState(0);
  const [showAddSources, setShowAddSources] = useState(false);
  const [addFolderId, setAddFolderId] = useState("");
  const [showHidden, setShowHidden] = useState(false);

  // An empty query shows no results: derive that during render instead of
  // clearing the search state from an effect.
  const queryActive = globalQuery.trim().length > 0;
  const shownWordHits = queryActive ? wordHits : [];
  const shownCardHits = queryActive ? cardHits : [];
  const shownSearching = queryActive ? searching : false;

  useEffect(() => {
    const q = globalQuery.trim();
    if (!q) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/words?q=${encodeURIComponent(q)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setWordHits(data.words || []);
          setCardHits(data.cards || []);
        }
      } catch {
        // ignore abort
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [globalQuery, activeChild?.id]);

  const foldersKey = `${activeChild?.id ?? ""}|${foldersNonce}`;
  const [prevFoldersKey, setPrevFoldersKey] = useState(foldersKey);
  if (prevFoldersKey !== foldersKey) {
    setPrevFoldersKey(foldersKey);
    setLoading(true);
  }

  useEffect(() => {
    let active = true;
    const query = activeChild?.id ? `?childId=${encodeURIComponent(activeChild.id)}` : "";
    fetch(`/api/folders${query}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const list = (data.folders || []) as FolderWithStats[];
        setFolders(list);
        const firstGrade = list.find((f) => f.kind === "grade" && !f.parent_id);
        setSelectedGradeId((prev) => {
          if (prev && list.some((f) => f.id === prev)) return prev;
          return firstGrade ? firstGrade.id : null;
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeChild?.id, foldersNonce]);

  const topLevelFolders = useMemo(
    () => folders.filter((f) => f.parent_id === null),
    [folders]
  );

  const activeGrade = useMemo(
    () => topLevelFolders.find((f) => f.id === selectedGradeId) || topLevelFolders[0] || null,
    [topLevelFolders, selectedGradeId]
  );

  const visibleSubjects = useMemo(() => {
    if (!activeGrade) return folders.filter((f) => f.parent_id === null);
    const children = folders.filter((f) => f.parent_id === activeGrade.id);
    return children.length > 0 ? children : [activeGrade];
  }, [folders, activeGrade]);

  // Term-archived subjects never show here (not even behind the hidden
  // toggle — that toggle is only for «اختيار كتبي» choices).
  const hiddenSubjectsCount = visibleSubjects.filter((f) => f.hidden && !f.archived).length;
  const shownSubjects = visibleSubjects.filter(
    (f) => !f.archived && (showHidden || !f.hidden)
  );
  const subjectTermGroups = groupByTerm(shownSubjects, (f) => normalizeTerm(f.term));
  const setHiddenLocal = (id: string, hidden: boolean) =>
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, hidden } : f)));

  const firstPlayableEnglish = useMemo(
    () =>
      folders.find((f) => !f.hidden && !f.archived && f.subject_type === "english" && f.words_count > 0 && f.kind === "unit") ||
      folders.find((f) => !f.hidden && !f.archived && f.subject_type === "english" && f.words_count > 0) ||
      null,
    [folders]
  );

  const folderNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of folders) map.set(f.id, f.name);
    return map;
  }, [folders]);

  const addableFolders = useMemo(() => {
    const units = folders.filter((f) => f.kind === "unit" && !f.hidden && !f.archived);
    if (units.length > 0) return units;
    const subjects = folders.filter((f) => f.kind === "subject" && !f.hidden && !f.archived);
    if (subjects.length > 0) return subjects;
    return folders;
  }, [folders]);

  const addFolderLabel = (f: FolderWithStats) => {
    const parentName = f.parent_id ? folderNameMap.get(f.parent_id) : undefined;
    const grandName =
      f.parent_id && parentName
        ? folders.find((x) => x.id === f.parent_id)?.parent_id
        : undefined;
    const grandLabel = grandName ? folderNameMap.get(grandName) : undefined;
    if (grandLabel && parentName) return `${grandLabel} / ${parentName} / ${f.name}`;
    if (parentName) return `${parentName} / ${f.name}`;
    return f.name;
  };

  const selectedAddFolder = useMemo(
    () => addableFolders.find((f) => f.id === addFolderId) || addableFolders[0] || null,
    [addableFolders, addFolderId]
  );

  const canAddSources = Boolean(authenticated || activeChild?.can_add_sources);

  const openAddSources = () => {
    const preferred =
      addableFolders.find((f) => f.id === addFolderId)?.id ||
      addableFolders.find((f) => f.kind === "unit")?.id ||
      addableFolders[0]?.id ||
      "";
    setAddFolderId(preferred);
    setShowAddSources(true);
    requestAnimationFrame(() => {
      document.getElementById("add-sources-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const isKgStudent = Boolean(!authenticated && studentAuthenticated && isKgGrade(activeChild?.grade_level));

  const masteryPercent =
    stats.totalWords > 0 ? Math.round((stats.masteredWords / stats.totalWords) * 100) : 0;

  if (isKgStudent) {
    return (
      <AppShell>
        <section className="tactile-card rounded-3xl p-4 sm:p-5 mb-4 bg-gradient-to-l from-[#FFFDF9] to-[#FAF1DC] border-2 border-[#E6A817]/35 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#146B5E]/12 text-xs font-extrabold text-[#146B5E]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{activeChild?.grade_level || "KG"}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
              {activeChild?.avatar && <ChildAvatarBadge avatar={activeChild.avatar} size="lg" />}
              <span>أهلاً يا {activeChild?.name || settings.childName}!</span>
            </h1>
            <p className="text-sm font-bold text-[#5C6370]">يلا نلعب ونجمع النجوم! ⭐</p>
          </div>
          <div className="px-5 py-3.5 rounded-2xl bg-[#FFFDF9] border-2 border-[#E4D9C8] flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E6A817]/15 text-[#B87D00] flex items-center justify-center">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-[#1F242B]">{stats.totalStars}</div>
              <div className="text-xs font-bold text-[#5C6370]">مجموع النجوم</div>
            </div>
          </div>
        </section>

        <KgHomeCard />
        <ParentQuizzesCard />
        <details className="tactile-card rounded-3xl p-4 mt-4">
          <summary className="min-h-[48px] flex items-center cursor-pointer text-base font-extrabold text-[#1F242B]">🏆 شهاداتي ومستواي</summary>
          <div className="pt-3 space-y-4">
            <CertificatesCard />
            <LevelsMapCard />
            <GamificationPanel />
          </div>
        </details>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <MyStudyHome
        childSwitcher={
          <>
            {/* Quick Child Avatar Switcher (Parent Only) */}
            {authenticated && childrenList.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-2">
                <span className="text-xs font-bold text-[#5C6370] shrink-0">من يذاكر الآن؟</span>
                {childrenList.map((ch) => {
                  const isCurrent = ch.id === activeChild?.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => selectChild(ch.id)}
                      className={`px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                        isCurrent
                          ? "bg-[#1F242B] text-[#FFFDF9] shadow-sm"
                          : "bg-[#FFFDF9] text-[#1F242B] border border-[#E4D9C8] hover:border-[#2457A7]"
                      }`}
                    >
                      <ChildAvatarBadge avatar={ch.avatar} size="xs" />
                      <span>{ch.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        }
        subjects={
          <>
          <div className="flex flex-wrap items-center gap-3 mb-5">
            {canAddSources ? (
              <button
                type="button"
                onClick={openAddSources}
                className="tactile-btn tactile-btn-primary min-h-[48px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <FilePlus className="w-4 h-4" />
                <span>إضافة دروس / PDF</span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                title="اطلب من ولي الأمر يفتح لك صلاحية الإضافة"
                className="tactile-btn tactile-btn-soft min-h-[48px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2 text-[#5C6370] opacity-70 cursor-not-allowed"
              >
                <Lock className="w-4 h-4" />
                <span>إضافة دروس / PDF</span>
              </button>
            )}
            <p className="text-xs sm:text-sm font-bold text-[#5C6370]">
              اضغط على أي كلمة إنجليزية لتسمع نطقها الصحيح، العب ألعاب الحفظ السريعة، واختبر نفسك في كل المواد.
            </p>
          </div>

          {showAddSources && canAddSources && (
            <section id="add-sources-panel" className="mb-8 scroll-mt-28">
              <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-5 border-2 border-[#C44A20]/30">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
                      <FilePlus className="w-5 h-5 text-[#C44A20]" />
                      <span>إضافة دروس / PDF</span>
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5C6370] mt-1">
                      اختار المادة أو الدرس، وبعدين ارفع PDF أو صور أو اكتب النص.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddSources(false)}
                    className="tactile-btn tactile-btn-soft min-h-[44px] min-w-[44px] px-3 rounded-xl inline-flex items-center justify-center cursor-pointer"
                    aria-label="إغلاق"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {addableFolders.length === 0 ? (
                  <p className="text-sm font-bold text-[#5C6370]">
                    مفيش مجلدات لسه. اطلب من ولي الأمر ينشئ المواد أولاً، وبعدها تقدر ترفع الدروس من هنا.
                  </p>
                ) : (
                  <>
                    <div>
                      <label htmlFor="home-add-folder" className="block text-xs font-bold text-[#1F242B] mb-1.5">
                        اختار المادة أو الدرس:
                      </label>
                      <select
                        id="home-add-folder"
                        value={selectedAddFolder?.id || ""}
                        onChange={(e) => setAddFolderId(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none"
                      >
                        {addableFolders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {addFolderLabel(f)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <CameraPagesUpload
                      key={selectedAddFolder?.id || "none"}
                      folders={addableFolders.map((f) => ({ id: f.id, label: addFolderLabel(f) }))}
                      defaultFolderId={selectedAddFolder?.id}
                      defaultOtherSources={Boolean(selectedAddFolder && selectedAddFolder.kind !== "grade")}
                      canGenerate={Boolean(authenticated || activeChild?.can_generate_ai)}
                      onSaved={async () => setFoldersNonce((n) => n + 1)}
                    />
                    {selectedAddFolder && (
                      <SourceImporter
                        key={selectedAddFolder.id}
                        folder={selectedAddFolder}
                        defaultOtherSources={selectedAddFolder.kind !== "grade"}
                        onSaved={async () => setFoldersNonce((n) => n + 1)}
                      />
                    )}
                  </>
                )}
              </div>
            </section>
          )}
            <KgHomeCard />

          {/* Global Word Search Across All Units & Pages */}
          <section className="mb-7 tactile-card rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-[#5C6370] absolute right-4 pointer-events-none" />
              <input
                type="text"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="ابحث عن أي كلمة (إنجليزي أو عربي) لمعرفة في أي وحدة وأي صفحة..."
                className="w-full pr-11 pl-10 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] placeholder:text-[#8B8172] outline-none focus:border-[#2457A7]"
              />
              {globalQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setGlobalQuery("")}
                  aria-label="مسح البحث"
                  className="absolute left-3 p-1 rounded-lg text-[#5C6370] hover:text-[#1F242B] hover:bg-[#E4D9C8]/50 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {globalQuery.trim() && (
              <div className="space-y-2 max-h-80 overflow-y-auto pt-1">
                {shownSearching ? (
                  <div className="text-center py-3 text-xs font-bold text-[#5C6370]">
                    جاري البحث...
                  </div>
                ) : shownWordHits.length === 0 && shownCardHits.length === 0 ? (
                  <RafiqState
                    kind="empty"
                    compact
                    title={`ملقيتش «${globalQuery.trim()}» في كلماتك`}
                    body="جرّب كلمة تانية، أو دور على ميزة بالاسم من صفحة «اكتشف»."
                    action={{ label: "روح لاكتشف", href: "/discover" }}
                  />
                ) : (
                  <>
                    {shownWordHits.map((w) => (
                      <div
                        key={w.id}
                        className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => speakEnglish(w.word, { accent: settings.ttsAccent })}
                            aria-label={`نطق ${w.word}`}
                            className="w-11 h-11 rounded-xl bg-[#2457A7]/12 text-[#2457A7] hover:bg-[#2457A7] hover:text-[#FFFDF9] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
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
                              <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#5C6370] text-[11px] font-bold">
                                {w.parent_folder_name ? `${w.parent_folder_name} / ` : ""}
                                {w.folder_name}
                              </span>
                            </div>
                          </div>
                        </div>

                        <Link
                          href={`/folder/${w.folder_id}${w.source_page != null ? `?pages=${w.source_page}` : ""}`}
                          className="tactile-btn tactile-btn-teal px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
                        >
                          <span>{w.source_page != null ? `فتح صفحة ${w.source_page}` : "فتح الدرس"}</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    ))}

                    {shownCardHits.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[#1F242B] truncate">{c.front}</div>
                          <div className="text-xs text-[#146B5E] truncate mt-0.5">{c.back}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {c.source_page != null && (
                              <span className="px-2 py-0.5 rounded-full bg-[#2457A7] text-[#FFFDF9] text-[11px] font-extrabold">
                                صفحة {c.source_page}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#5C6370] text-[11px] font-bold">
                              {c.parent_folder_name ? `${c.parent_folder_name} / ` : ""}
                              {c.folder_name}
                            </span>
                          </div>
                        </div>

                        <Link
                          href={`/folder/${c.folder_id}${c.source_page != null ? `?pages=${c.source_page}` : ""}`}
                          className="tactile-btn tactile-btn-teal px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 shrink-0"
                        >
                          <span>{c.source_page != null ? `فتح صفحة ${c.source_page}` : "فتح الدرس"}</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </section>
          {/* Grade / Root Folder Tabs */}
          {topLevelFolders.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-5">
              {topLevelFolders.map((grade) => {
                const active = activeGrade?.id === grade.id;
                return (
                  <button
                    key={grade.id}
                    type="button"
                    onClick={() => setSelectedGradeId(grade.id)}
                    aria-pressed={active}
                    className={`px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-bold whitespace-nowrap inline-flex items-center gap-2 transition-all cursor-pointer ${
                      active
                        ? "bg-[#1F242B] text-[#FFFDF9] shadow-sm"
                        : "bg-[#FFFDF9] text-[#5C6370] border border-[#E4D9C8] hover:text-[#1F242B]"
                    }`}
                  >
                    {grade.name.includes("تأسيس") ? (
                      <Blocks className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    {grade.name}
                  </button>
                );
              })}
            </div>
          )}
          {/* Subjects & Folders Explorer */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#1F242B] flex items-center gap-2">
                  <LibraryBig className="w-6 h-6 shrink-0 text-[#146B5E]" aria-hidden="true" />
                  {activeGrade ? `مواد ${activeGrade.name}` : "المجلدات والمواد الدراسية"}
                </h2>
                <p className="text-xs sm:text-sm text-[#5C6370]">
                  اختر المادة أو الوحدة لتبدأ اللعب والمراجعة
                </p>
                {activeGrade?.shared && (
                  <p className="text-[11px] text-[#146B5E] font-bold mt-1">
                    <Library className="w-3.5 h-3.5 inline-block align-[-2px] ms-1" aria-hidden="true" />
                    مكتبة مشتركة لكل طلاب الصف. أي كتاب مش بتستخدمه اخفيه من عندك بس.
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Link
                    href="/my-books"
                    data-testid="my-books-link-subjects"
                    className="tactile-btn tactile-btn-teal min-h-[44px] px-4 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5"
                  >
                    <BookOpenCheck className="w-4 h-4" aria-hidden="true" />
                    <span>اختيار كتبي</span>
                  </Link>
                  <ShowHiddenToggle
                    count={hiddenSubjectsCount}
                    showing={showHidden}
                    onToggle={() => setShowHidden((v) => !v)}
                  />
                </div>
              </div>
              {activeGrade && (
                <Link
                  href={`/folder/${activeGrade.id}`}
                  className="text-xs sm:text-sm font-bold text-[#2457A7] hover:underline inline-flex items-center gap-1 min-h-[44px]"
                >
                  <span>عرض الكل</span>
                  <ChevronLeft className="w-4 h-4" />
                </Link>
              )}
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-36 rounded-3xl bg-[#F2EADB]/70 animate-pulse" />
                ))}
              </div>
            ) : shownSubjects.length === 0 && hiddenSubjectsCount === 0 ? (
              <RafiqState
                kind="empty"
                title="لسه مفيش مواد هنا"
                body={
                  authenticated
                    ? "افتح لوحة ولي الأمر لإضافة صف دراسي أو مادة ورفع الدروس، وهتظهر هنا على طول."
                    : "اطلب من ولي الأمر ينشئ المواد أولاً، وبعدها تقدر ترفع الدروس وتلعب من هنا."
                }
                action={authenticated ? { label: "الذهاب للوحة ولي الأمر", href: "/parent" } : undefined}
              />
            ) : (
              <div className="space-y-6">
              {subjectTermGroups.map((group) => (
              <div key={group.term}>
              {subjectTermGroups.length > 1 && (
                <h3 className="text-sm sm:text-base font-extrabold text-[#146B5E] mb-3" data-testid={`term-group-${group.term}`}>
                  {group.label}
                </h3>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                {group.items.map((folder) => {
                  const meta = SUBJECT_META[folder.subject_type] || SUBJECT_META.other;
                  const subUnits = folders.filter((f) => f.parent_id === folder.id);
                  const totalItems = folder.words_count + folder.cards_count + folder.questions_count;

                  return (
                    <div key={folder.id} className={`relative ${folder.hidden ? "opacity-60" : ""}`}>
                    {folder.kind !== "grade" && (
                      <HideBookButton
                        folderId={folder.id}
                        hidden={Boolean(folder.hidden)}
                        childId={activeChild?.id}
                        onChange={(h) => setHiddenLocal(folder.id, h)}
                        className="absolute bottom-3 left-3 z-10"
                      />
                    )}
                    <Link
                      href={`/folder/${folder.id}`}
                      className="tactile-card tactile-card-interactive rounded-3xl p-5 sm:p-6 pb-14 flex flex-col justify-between gap-4 group h-full"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <FolderCover folder={folder} variant="card" />
                          <div>
                            <div className="text-[11px] font-bold text-[#5C6370]">{meta.label}</div>
                            <h3 className="text-lg sm:text-xl font-extrabold text-[#1F242B] group-hover:text-[#C44A20] transition-colors">
                              {folder.name}
                            </h3>
                          </div>
                        </div>

                        <span className="w-9 h-9 rounded-xl bg-[#F2EADB] text-[#5C6370] group-hover:bg-[#C44A20] group-hover:text-[#FFFDF9] flex items-center justify-center transition-colors shrink-0">
                          <ArrowLeft className="w-4 h-4" />
                        </span>
                      </div>

                      {folder.description && (
                        <p className="text-xs sm:text-sm text-[#5C6370] line-clamp-2">
                          {folder.description}
                        </p>
                      )}

                      {/* Quick Stats Pills */}
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E4D9C8]/70">
                        {subUnits.length > 0 && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#F2EADB] text-xs font-bold text-[#1F242B]">
                            {subUnits.length} {subUnits.length === 1 ? "درس" : "دروس"}
                          </span>
                        )}
                        {folder.words_count > 0 && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#2457A7]/10 text-xs font-bold text-[#2457A7]">
                            {folder.words_count} كلمة
                          </span>
                        )}
                        {folder.cards_count > 0 && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#146B5E]/10 text-xs font-bold text-[#146B5E]">
                            {folder.cards_count} بطاقة
                          </span>
                        )}
                        {folder.questions_count > 0 && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#E6A817]/15 text-xs font-bold text-[#8B6207]">
                            {folder.questions_count} سؤال
                          </span>
                        )}
                        {totalItems === 0 && subUnits.length === 0 && (
                          <span className="text-xs text-[#5C6370]">
                            {canAddSources ? "جاهز لإضافة الدروس" : "جاهز لإضافة الدروس بعد ما ولي الأمر يفتح الصلاحية"}
                          </span>
                        )}
                        {folder.hidden && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#5C6370]/10 text-xs font-bold text-[#5C6370]">
                            مخفي عندك
                          </span>
                        )}
                        {folder.kind === "subject" && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#146B5E]/10 text-xs font-bold text-[#146B5E]">
                            {TERM_BADGES[normalizeTerm(folder.term)]}
                          </span>
                        )}
                      </div>
                    </Link>
                    </div>
                  );
                })}
              </div>
              </div>
              ))}
              </div>
            )}
          </section>
          </>
        }
        mastery={
          <>
          <section className="tactile-card rounded-3xl p-5 sm:p-6 mb-7 space-y-4" data-testid="mastery-card">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#5C6370]">تقدم حفظ الكلمات</div>
                <div className="text-3xl font-extrabold text-[#1F242B] mt-1">
                  {stats.masteredWords}
                  <span className="text-base font-semibold text-[#5C6370]"> / {stats.totalWords}</span>
                </div>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center">
                <Trophy className="w-6 h-6" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="h-3 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
                <div
                  className="h-full rounded-full bg-[#146B5E] transition-all duration-500"
                  style={{ width: `${masteryPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs font-semibold text-[#5C6370]">
                <span>نسبة الإتقان: {masteryPercent}%</span>
                <span>{stats.totalStars} نجمة مكتسبة</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {stats.weakWordsCount > 0 && (
                <Link
                  href="/weak-words"
                  className="tactile-btn tactile-btn-primary px-4 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>راجع الكلمات الصعبة ({stats.weakWordsCount})</span>
                </Link>
              )}
              {firstPlayableEnglish && (
                <Link
                  href={`/folder/${firstPlayableEnglish.id}`}
                  className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2"
                >
                  <BookOpen className="w-4 h-4 text-[#2457A7]" />
                  <span>استعرض {firstPlayableEnglish.name}</span>
                </Link>
              )}
            </div>
          </section>
          </>
        }
      />
    </AppShell>
  );
}
