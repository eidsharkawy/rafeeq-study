"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  FolderPlus,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
} from "lucide-react";
import { speakEnglish } from "@/lib/tts";
import type {
  FolderKind,
  FolderPageSummary,
  FolderWithStats,
  LessonMedia,
  QuizQuestion,
  StudyCard,
  SubjectType,
  VocabWord,
} from "@/lib/types";
import { useApp } from "../AppProvider";
import { LessonMediaPlayer } from "../LessonMediaPlayer";
import { SUBJECT_META } from "../SubjectBadge";

export function FoldersManagerTab({
  folders,
  selectedFolderId,
  onSelectFolder,
  onRefreshFolders,
  onOpenAiStudio,
}: {
  folders: FolderWithStats[];
  selectedFolderId: string;
  onSelectFolder: (id: string) => void;
  onRefreshFolders: () => Promise<void>;
  onOpenAiStudio: (folderId: string) => void;
}) {
  const { settings, activeChild } = useApp();

  // Create Folder Form State
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<FolderKind>("unit");
  const [newParentId, setNewParentId] = useState<string>("");
  const [newSubject, setNewSubject] = useState<SubjectType>("english");
  const [newGradeLevel, setNewGradeLevel] = useState("الصف الرابع الابتدائي");
  const [creating, setCreating] = useState(false);

  // Selected folder details
  const [words, setWords] = useState<VocabWord[]>([]);
  const [cards, setCards] = useState<StudyCard[]>([]);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [media, setMedia] = useState<LessonMedia[]>([]);
  const [availablePages, setAvailablePages] = useState<FolderPageSummary[]>([]);
  const [quizPages, setQuizPages] = useState<number[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Manual quick-add word
  const [manualWord, setManualWord] = useState("");
  const [manualMeaning, setManualMeaning] = useState("");
  const [manualPhonetic, setManualPhonetic] = useState("");
  const [manualExample, setManualExample] = useState("");
  const [manualWordPage, setManualWordPage] = useState("");

  // Manual quick-add question
  const [qPrompt, setQPrompt] = useState("");
  const [qOpt1, setQOpt1] = useState("");
  const [qOpt2, setQOpt2] = useState("");
  const [qOpt3, setQOpt3] = useState("");
  const [qOpt4, setQOpt4] = useState("");
  const [qCorrectIdx, setQCorrectIdx] = useState(0);
  const [qPage, setQPage] = useState("");

  // AI Generate extra quiz state
  const [quizCount, setQuizCount] = useState(8);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId) || null,
    [folders, selectedFolderId]
  );

  const loadFolderItems = async (id: string) => {
    if (!id) return;
    setLoadingDetails(true);
    try {
      const res = await fetch(`/api/folders/${id}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setWords(json.words || []);
        setCards(json.cards || []);
        setQuestions(json.questions || []);
        setMedia(json.media || []);
        setAvailablePages(json.availablePages || []);
      }
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    if (selectedFolderId) {
      setQuizPages([]);
      loadFolderItems(selectedFolderId);
    }
  }, [selectedFolderId]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const parent = folders.find((f) => f.id === newParentId);
      const subject = newKind === "unit" && parent ? parent.subject_type : newSubject;
      const color = SUBJECT_META[subject]?.color || "#2457A7";
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          kind: newKind,
          parent_id: newParentId || null,
          child_id: activeChild?.id,
          subject_type: subject,
          grade_level: newKind === "grade" ? newName : parent?.grade_level || newGradeLevel,
          color,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setNewName("");
        setShowCreate(false);
        await onRefreshFolders();
        if (data.folder?.id) onSelectFolder(data.folder.id);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteFolder = async (id: string, name: string) => {
    if (!confirm(`هل تريد حذف مجلد "${name}" وكل ما بداخله نهائياً؟`)) return;
    const res = await fetch(`/api/folders/${id}`, { method: "DELETE" });
    if (res.ok) {
      await onRefreshFolders();
      if (selectedFolderId === id) {
        const remaining = folders.filter((f) => f.id !== id);
        onSelectFolder(remaining[0]?.id || "");
      }
    }
  };

  const handleAddManualWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolderId || !manualWord.trim() || !manualMeaning.trim()) return;
    const parsedPage = manualWordPage.trim() ? Number(manualWordPage.trim()) : null;
    const res = await fetch("/api/words", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder_id: selectedFolderId,
        words: [
          {
            word: manualWord,
            meaning_ar: manualMeaning,
            phonetic_ar: manualPhonetic,
            example_en: manualExample,
            source_page: parsedPage && Number.isFinite(parsedPage) ? parsedPage : null,
          },
        ],
      }),
    });
    if (res.ok) {
      setManualWord("");
      setManualMeaning("");
      setManualPhonetic("");
      setManualExample("");
      setManualWordPage("");
      await loadFolderItems(selectedFolderId);
      await onRefreshFolders();
    }
  };

  const handleAddManualQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = [qOpt1, qOpt2, qOpt3, qOpt4].map((o) => o.trim()).filter(Boolean);
    if (!selectedFolderId || !qPrompt.trim() || opts.length < 2) return;
    const correct = opts[Math.min(qCorrectIdx, opts.length - 1)] || opts[0];
    const parsedPage = qPage.trim() ? Number(qPage.trim()) : null;
    const res = await fetch("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder_id: selectedFolderId,
        questions: [
          {
            question_type: "mcq",
            prompt: qPrompt,
            options: opts,
            correct_answer: correct,
            source_page: parsedPage && Number.isFinite(parsedPage) ? parsedPage : null,
          },
        ],
      }),
    });
    if (res.ok) {
      setQPrompt("");
      setQOpt1("");
      setQOpt2("");
      setQOpt3("");
      setQOpt4("");
      setQPage("");
      await loadFolderItems(selectedFolderId);
      await onRefreshFolders();
    }
  };

  const handleUpdateItemPage = async (
    kind: "words" | "cards" | "questions",
    itemId: string,
    rawVal: string
  ) => {
    const trimmed = rawVal.trim();
    const nextPage = trimmed ? Math.round(Number(trimmed)) : null;
    if (nextPage !== null && (!Number.isInteger(nextPage) || nextPage < 1 || nextPage > 5000)) {
      return;
    }
    const res = await fetch(`/api/${kind}/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source_page: nextPage }),
    });
    if (res.ok) {
      await loadFolderItems(selectedFolderId);
    }
  };

  const handleDeleteWord = async (id: string) => {
    await fetch(`/api/words/${id}`, { method: "DELETE" });
    await loadFolderItems(selectedFolderId);
    await onRefreshFolders();
  };

  const handleDeleteCard = async (id: string) => {
    await fetch(`/api/cards/${id}`, { method: "DELETE" });
    await loadFolderItems(selectedFolderId);
    await onRefreshFolders();
  };

  const handleDeleteQuestion = async (id: string) => {
    await fetch(`/api/questions/${id}`, { method: "DELETE" });
    await loadFolderItems(selectedFolderId);
    await onRefreshFolders();
  };

  const handleGenerateMoreQuiz = async () => {
    if (!selectedFolderId) return;
    setGeneratingQuiz(true);
    setStatusMsg("");
    try {
      const res = await fetch("/api/ai/generate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderId: selectedFolderId,
          count: quizCount,
          saveImmediately: true,
          pages: quizPages.length > 0 ? quizPages : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر توليد الأسئلة");
      setStatusMsg(
        quizPages.length > 0
          ? `تم توليد وإضافة ${data.questions?.length || 0} أسئلة لصفحات (${quizPages.join("، ")})!`
          : `تم توليد وإضافة ${data.questions?.length || 0} أسئلة جديدة بالذكاء الاصطناعي!`
      );
      await loadFolderItems(selectedFolderId);
      await onRefreshFolders();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "خطأ في التوليد");
    } finally {
      setGeneratingQuiz(false);
    }
  };

  // Build hierarchical display
  const rootFolders = folders.filter((f) => !f.parent_id);

  const renderFolderNode = (folder: FolderWithStats, depth = 0) => {
    const children = folders.filter((f) => f.parent_id === folder.id);
    const active = selectedFolderId === folder.id;
    return (
      <div key={folder.id} className="space-y-1">
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
            active
              ? "bg-[#1F242B] text-[#FFFDF9]"
              : "bg-[#FAF6EE] hover:bg-[#F2EADB] text-[#1F242B]"
          }`}
          style={{ marginRight: `${depth * 14}px` }}
          onClick={() => onSelectFolder(folder.id)}
        >
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold truncate">{folder.name}</div>
            <div className={`text-[11px] ${active ? "text-[#E4D9C8]" : "text-[#5C6370]"}`}>
              {folder.words_count > 0 && `${folder.words_count} كلمة `}
              {folder.cards_count > 0 && `${folder.cards_count} بطاقة `}
              {folder.questions_count > 0 && `• ${folder.questions_count} سؤال`}
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteFolder(folder.id, folder.name);
            }}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              active ? "hover:bg-white/15 text-[#FFFDF9]" : "hover:bg-[#C93B3B]/15 text-[#C93B3B]"
            }`}
            title="حذف المجلد"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        {children.map((c) => renderFolderNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Sidebar: Folder Tree */}
      <div className="lg:col-span-4 tactile-card rounded-3xl p-4 sm:p-5 space-y-4 h-fit">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-base text-[#1F242B]">شجرة المجلدات</h3>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="tactile-btn tactile-btn-primary px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>مجلد جديد</span>
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateFolder} className="p-3.5 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] space-y-2.5">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="اسم المجلد (مثال: Unit 2 أو الصف الخامس)"
              className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as FolderKind)}
                className="px-2.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              >
                <option value="grade">سنة دراسية</option>
                <option value="subject">مادة دراسية</option>
                <option value="unit">درس / وحدة</option>
              </select>

              <select
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value as SubjectType)}
                className="px-2.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              >
                <option value="english">إنجليزي</option>
                <option value="arabic">عربي</option>
                <option value="science">علوم</option>
                <option value="social">دراسات</option>
                <option value="math">رياضيات</option>
                <option value="other">أخرى</option>
              </select>
            </div>

            {newKind !== "grade" && (
              <select
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              >
                <option value="">بدون مجلد أب (مستوى رئيسي)</option>
                {folders
                  .filter((f) => f.kind !== "unit")
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      داخل: {f.name}
                    </option>
                  ))}
              </select>
            )}

            {newKind === "subject" && (
              <input
                type="text"
                value={newGradeLevel}
                onChange={(e) => setNewGradeLevel(e.target.value)}
                placeholder="الصف الدراسي (اختياري)"
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold outline-none"
              />
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full tactile-btn tactile-btn-teal py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              {creating ? "جاري الإنشاء..." : "إنشاء المجلد"}
            </button>
          </form>
        )}

        <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-0.5">
          {rootFolders.map((f) => renderFolderNode(f, 0))}
        </div>
      </div>

      {/* Right Panel: Selected Folder Content */}
      <div className="lg:col-span-8 space-y-5">
        {!activeFolder ? (
          <div className="tactile-card rounded-3xl p-8 text-center text-sm text-[#5C6370]">
            اختر مجلداً من القائمة لإدارة محتواه أو استيراد دروس جديدة.
          </div>
        ) : (
          <>
            {/* Folder Header + AI Actions */}
            <div className="tactile-card rounded-3xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[#5C6370]">
                    {SUBJECT_META[activeFolder.subject_type]?.label}
                  </div>
                  <h2 className="text-xl font-extrabold text-[#1F242B]">{activeFolder.name}</h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAiStudio(activeFolder.id)}
                    className="tactile-btn tactile-btn-primary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>رفع PDF / صور لهذا المجلد</span>
                  </button>

                  <select
                    value={quizCount}
                    onChange={(e) => setQuizCount(Number(e.target.value))}
                    disabled={generatingQuiz}
                    aria-label="عدد أسئلة الاختبار المراد توليدها"
                    className="px-2.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-bold text-[#1F242B] cursor-pointer"
                  >
                    <option value={6}>6 أسئلة</option>
                    <option value={8}>8 أسئلة</option>
                    <option value={12}>12 سؤال</option>
                    <option value={16}>16 سؤال</option>
                  </select>

                  <button
                    type="button"
                    disabled={generatingQuiz}
                    onClick={handleGenerateMoreQuiz}
                    className="tactile-btn tactile-btn-teal px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Wand2 className="w-4 h-4" />
                    <span>
                      {generatingQuiz
                        ? "جاري التوليد..."
                        : quizPages.length > 0
                          ? `توليد اختبار للصفحات (${quizPages.length})`
                          : "توليد اختبار إضافي AI"}
                    </span>
                  </button>
                </div>
              </div>

              {availablePages.some((p) => p.page !== null) && (
                <div className="pt-2 border-t border-[#E4D9C8]/70 flex flex-wrap items-center gap-1.5 text-xs max-h-36 overflow-y-auto">
                  <span className="font-bold text-[#5C6370] ml-1">توليد الاختبار على:</span>
                  <button
                    type="button"
                    onClick={() => setQuizPages([])}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                      quizPages.length === 0
                        ? "bg-[#146B5E] text-[#FFFDF9]"
                        : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370]"
                    }`}
                  >
                    كل الوحدة
                  </button>
                  {availablePages
                    .filter((p): p is FolderPageSummary & { page: number } => p.page !== null)
                    .map((p) => {
                      const active = quizPages.includes(p.page);
                      return (
                        <button
                          key={p.page}
                          type="button"
                          onClick={() =>
                            setQuizPages((prev) =>
                              prev.includes(p.page)
                                ? prev.filter((x) => x !== p.page)
                                : [...prev, p.page].sort((a, b) => a - b)
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                            active
                              ? "bg-[#2457A7] text-[#FFFDF9]"
                              : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]"
                          }`}
                        >
                          ص {p.page} · {p.questions_count}س
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            {statusMsg && (
              <div className="p-3.5 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs sm:text-sm font-bold text-[#146B5E]">
                {statusMsg}
              </div>
            )}

            <LessonMediaPlayer
              folderId={activeFolder.id}
              media={media}
              selectedPages={quizPages}
              canManage={true}
              onMediaChanged={() => loadFolderItems(selectedFolderId)}
            />

            {/* Quick Manual Add Word (for English or general) */}
            {activeFolder.subject_type === "english" && (
              <form onSubmit={handleAddManualWord} className="tactile-card rounded-3xl p-5 space-y-3">
                <h3 className="font-extrabold text-sm text-[#1F242B]">إضافة كلمة إنجليزية يدوياً</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={manualWord}
                    onChange={(e) => setManualWord(e.target.value)}
                    placeholder="English word (e.g. giraffe)"
                    className="px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-english font-bold outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={manualMeaning}
                    onChange={(e) => setManualMeaning(e.target.value)}
                    placeholder="المعنى بالعربية (مثال: زرافة)"
                    className="px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none"
                  />
                  <input
                    type="text"
                    value={manualPhonetic}
                    onChange={(e) => setManualPhonetic(e.target.value)}
                    placeholder="النطق بالعربي اختياري (جي-راف)"
                    className="px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs outline-none"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={manualExample}
                    onChange={(e) => setManualExample(e.target.value)}
                    placeholder="Example sentence (optional)"
                    className="px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-english outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={manualWordPage}
                    onChange={(e) => setManualWordPage(e.target.value)}
                    placeholder="رقم الصفحة (اختياري)"
                    className="w-40 px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-bold outline-none"
                  />
                  <button
                    type="submit"
                    className="tactile-btn tactile-btn-soft px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة الكلمة</span>
                  </button>
                </div>
              </form>
            )}

            {/* Quick Manual Add Question */}
            <form onSubmit={handleAddManualQuestion} className="tactile-card rounded-3xl p-5 space-y-3">
              <h3 className="font-extrabold text-sm text-[#1F242B]">إضافة سؤال اختيار من متعدد يدوياً</h3>
              <input
                type="text"
                required
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="اكتب نص السؤال..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                {[
                  { val: qOpt1, set: setQOpt1, idx: 0, label: "الخيار الأول" },
                  { val: qOpt2, set: setQOpt2, idx: 1, label: "الخيار الثاني" },
                  { val: qOpt3, set: setQOpt3, idx: 2, label: "الخيار الثالث (اختياري)" },
                  { val: qOpt4, set: setQOpt4, idx: 3, label: "الخيار الرابع (اختياري)" },
                ].map((o) => (
                  <div key={o.idx} className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="correctOpt"
                      checked={qCorrectIdx === o.idx}
                      onChange={() => setQCorrectIdx(o.idx)}
                      title="حدد كإجابة صحيحة"
                      className="accent-[#146B5E]"
                    />
                    <input
                      type="text"
                      value={o.val}
                      onChange={(e) => o.set(e.target.value)}
                      placeholder={o.label}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-bold outline-none"
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={qPage}
                  onChange={(e) => setQPage(e.target.value)}
                  placeholder="رقم الصفحة (اختياري)"
                  className="w-40 px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-bold outline-none"
                />
                <button
                  type="submit"
                  className="tactile-btn tactile-btn-soft px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة السؤال</span>
                </button>
              </div>
            </form>

            {/* Existing Items Lists */}
            {loadingDetails ? (
              <div className="h-32 rounded-2xl bg-[#F2EADB] animate-pulse" />
            ) : (
              <div className="space-y-4">
                {words.length > 0 && (
                  <div className="tactile-card rounded-3xl p-5 space-y-3">
                    <h4 className="font-extrabold text-sm text-[#1F242B]">
                      الكلمات المحفوظة ({words.length})
                    </h4>
                    <div className="divide-y divide-[#E4D9C8]/70">
                      {words.map((w) => (
                        <div key={w.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => speakEnglish(w.word, { accent: settings.ttsAccent })}
                              className="w-8 h-8 rounded-lg bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                            <div className="min-w-0">
                              <span className="font-english font-bold text-sm text-[#1F242B]" dir="ltr">
                                {w.emoji} {w.word}
                              </span>
                              <span className="mx-2 text-[#B5A996]">—</span>
                              <span className="text-sm font-semibold text-[#146B5E]">
                                {w.meaning_ar}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label className="text-[11px] font-bold text-[#5C6370] inline-flex items-center gap-1">
                              <span>ص</span>
                              <input
                                key={`${w.id}-${w.source_page ?? ""}`}
                                type="number"
                                min={1}
                                max={5000}
                                defaultValue={w.source_page ?? ""}
                                placeholder="—"
                                title="رقم الصفحة (اضغط Enter أو اخرج للحفظ)"
                                onBlur={(e) => {
                                  if (e.target.value !== String(w.source_page ?? "")) {
                                    handleUpdateItemPage("words", w.id, e.target.value);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.currentTarget.blur();
                                  }
                                }}
                                className="w-12 px-1.5 py-1 rounded-lg bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-bold text-center"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => handleDeleteWord(w.id)}
                              className="p-1.5 text-[#C93B3B] hover:bg-[#C93B3B]/10 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {cards.length > 0 && (
                  <div className="tactile-card rounded-3xl p-5 space-y-3">
                    <h4 className="font-extrabold text-sm text-[#1F242B]">
                      بطاقات المفاهيم ({cards.length})
                    </h4>
                    <div className="space-y-2">
                      {cards.map((c) => (
                        <div key={c.id} className="p-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-[#1F242B]">{c.front}</div>
                            <div className="text-xs text-[#146B5E] mt-0.5">{c.back}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label className="text-[11px] font-bold text-[#5C6370] inline-flex items-center gap-1">
                              <span>ص</span>
                              <input
                                key={`${c.id}-${c.source_page ?? ""}`}
                                type="number"
                                min={1}
                                max={5000}
                                defaultValue={c.source_page ?? ""}
                                placeholder="—"
                                onBlur={(e) => {
                                  if (e.target.value !== String(c.source_page ?? "")) {
                                    handleUpdateItemPage("cards", c.id, e.target.value);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") e.currentTarget.blur();
                                }}
                                className="w-12 px-1.5 py-1 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold text-center"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => handleDeleteCard(c.id)}
                              className="p-1.5 text-[#C93B3B] hover:bg-[#C93B3B]/10 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {questions.length > 0 && (
                  <div className="tactile-card rounded-3xl p-5 space-y-3">
                    <h4 className="font-extrabold text-sm text-[#1F242B]">
                      بنك الأسئلة ({questions.length})
                    </h4>
                    <div className="space-y-2">
                      {questions.map((q) => (
                        <div key={q.id} className="p-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-[#1F242B]">{q.prompt}</div>
                            <div className="text-xs text-[#146B5E] font-bold mt-0.5">
                              الإجابة: {q.correct_answer}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label className="text-[11px] font-bold text-[#5C6370] inline-flex items-center gap-1">
                              <span>ص</span>
                              <input
                                key={`${q.id}-${q.source_page ?? ""}`}
                                type="number"
                                min={1}
                                max={5000}
                                defaultValue={q.source_page ?? ""}
                                placeholder="—"
                                onBlur={(e) => {
                                  if (e.target.value !== String(q.source_page ?? "")) {
                                    handleUpdateItemPage("questions", q.id, e.target.value);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") e.currentTarget.blur();
                                }}
                                className="w-12 px-1.5 py-1 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold text-center"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(q.id)}
                              className="p-1.5 text-[#C93B3B] hover:bg-[#C93B3B]/10 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
