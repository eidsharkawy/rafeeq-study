"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookCopy,
  Check,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Volume2,
} from "lucide-react";
import { keepOriginalPdf } from "@/lib/book-upload-client";
import { buildPageChunks, compressImageFile, inspectPdf, slicePdfPages } from "@/lib/pdf-client";
import { speakEnglish } from "@/lib/tts";
import type {
  ExtractedCardDraft,
  ExtractedQuestionDraft,
  ExtractedVocabDraft,
  FolderWithStats,
} from "@/lib/types";
import { useApp } from "../AppProvider";
import { BookSplitterPanel } from "./BookSplitterPanel";

export function AiStudioTab({
  folders,
  initialFolderId,
  onSaved,
}: {
  folders: FolderWithStats[];
  initialFolderId: string;
  onSaved: (folderId: string) => Promise<void>;
}) {
  const { settings, activeChild } = useApp();
  const [pickedFolderId, setPickedFolderId] = useState(
    initialFolderId || folders.find((f) => f.kind === "unit")?.id || folders[0]?.id || ""
  );
  const setTargetFolderId = (id: string) => setPickedFolderId(id);
  // Derived selection (was an effect re-asserting it): a valid
  // initialFolderId always wins; otherwise the user's pick while it is
  // still in the list; otherwise the first unit / first folder.
  const targetFolderId =
    initialFolderId && folders.some((f) => f.id === initialFolderId)
      ? initialFolderId
      : pickedFolderId && folders.some((f) => f.id === pickedFolderId)
        ? pickedFolderId
        : folders.find((f) => f.kind === "unit")?.id || folders[0]?.id || "";
  const [inputType, setInputType] = useState<"book" | "pdf" | "images" | "manual">("book");
  const [questionCount, setQuestionCount] = useState(6);

  // PDF state
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfInfo, setPdfInfo] = useState<{ pageCount: number; sizeMB: number } | null>(null);
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(5);

  // Images state
  const [imageFiles, setImageFiles] = useState<File[]>([]);

  // Manual text / words state
  const [manualText, setManualText] = useState("");
  const [manualMode, setManualMode] = useState<"enrich" | "auto">("enrich");
  const [manualPage, setManualPage] = useState("");

  // Extraction state
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState("");
  const [extractError, setExtractError] = useState("");
  const [draftWords, setDraftWords] = useState<ExtractedVocabDraft[]>([]);
  const [draftCards, setDraftCards] = useState<ExtractedCardDraft[]>([]);
  const [draftQuestions, setDraftQuestions] = useState<ExtractedQuestionDraft[]>([]);
  const [draftSummary, setDraftSummary] = useState("");
  const [replaceSamePages, setReplaceSamePages] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [savedLinkHref, setSavedLinkHref] = useState("");

  // Quick inline new unit creator
  const [newUnitName, setNewUnitName] = useState("");
  const [creatingUnit, setCreatingUnit] = useState(false);

  const folderNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of folders) map.set(f.id, f.name);
    return map;
  }, [folders]);

  const selectedFolder = useMemo(
    () => folders.find((f) => f.id === targetFolderId) || null,
    [folders, targetFolderId]
  );

  const handlePdfPick = async (file: File | undefined) => {
    if (!file) return;
    setPdfFile(file);
    setExtractError("");
    try {
      const info = await inspectPdf(file);
      setPdfInfo(info);
      setStartPage(1);
      setEndPage(Math.min(5, info.pageCount));
    } catch {
      setPdfInfo(null);
      setExtractError("تعذر قراءة ملف PDF. تأكد أنه غير تالف.");
    }
  };

  const handleImagesPick = (list: FileList | null) => {
    if (!list) return;
    const arr = Array.from(list).slice(0, 6);
    setImageFiles(arr);
    setExtractError("");
  };

  const handleCreateInlineUnit = async () => {
    if (!newUnitName.trim() || !selectedFolder) return;
    setCreatingUnit(true);
    try {
      const parentId =
        selectedFolder.kind === "unit" ? selectedFolder.parent_id : selectedFolder.id;
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUnitName,
          kind: "unit",
          parent_id: parentId,
          child_id: activeChild?.id,
          subject_type: selectedFolder.subject_type,
          grade_level: selectedFolder.grade_level,
          color: selectedFolder.color,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setNewUnitName("");
        await onSaved(data.folder.id);
        setTargetFolderId(data.folder.id);
      }
    } finally {
      setCreatingUnit(false);
    }
  };

  const handleRunExtract = async () => {
    if (!targetFolderId) {
      setExtractError("اختر مجلداً أولاً");
      return;
    }
    setExtracting(true);
    setExtractProgress("");
    setExtractError("");
    setSavedNotice("");

    try {
      const isEnglishFolder = selectedFolder?.subject_type === "english";

      if (inputType === "pdf" && isEnglishFolder && endPage - startPage + 1 > 4) {
        if (!pdfFile) throw new Error("اختر ملف PDF أولاً");
        if (endPage - startPage + 1 > 24) {
          throw new Error("يُفضل تحديد حتى 24 صفحة في الاستخراج اليدوي، أو استخدام (تقسيم كتاب PDF كامل) للكتاب كله");
        }
        const chunks = buildPageChunks(startPage, endPage, 4);
        const results: Array<{
          vocab_words: ExtractedVocabDraft[];
          study_cards: ExtractedCardDraft[];
          questions: ExtractedQuestionDraft[];
          summary_text: string;
        } | undefined> = new Array(chunks.length);
        const baseQ = Math.max(1, Math.floor(questionCount / chunks.length));
        const remQ = questionCount % chunks.length;

        let doneCount = 0;
        let nextIdx = 0;
        const failedChunks: string[] = [];
        setExtractProgress(`جاري استخراج 0 / ${chunks.length} دفعات...`);

        const runWorker = async () => {
          while (nextIdx < chunks.length) {
            const i = nextIdx++;
            const ch = chunks[i];
            const sliced = await slicePdfPages(pdfFile, ch.start, ch.end);
            let chunkSucceeded = false;

            for (let attempt = 1; attempt <= 2; attempt++) {
              try {
                const fd = new FormData();
                fd.append("folderId", targetFolderId);
                fd.append("questionCount", String(baseQ + (i < remQ ? 1 : 0)));
                fd.append("pageStart", String(ch.start));
                fd.append("pageEnd", String(ch.end));
                fd.append("files", sliced);
                fd.append("mode", "english");

                const res = await fetch("/api/ai/extract", { method: "POST", body: fd });
                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || `فشل استخراج الصفحات ${ch.start}-${ch.end}`);
                }

                results[i] = {
                  vocab_words: (data.vocab_words || []) as ExtractedVocabDraft[],
                  study_cards: (data.study_cards || []) as ExtractedCardDraft[],
                  questions: (data.questions || []) as ExtractedQuestionDraft[],
                  summary_text: String(data.summary_text || ""),
                };
                chunkSucceeded = true;
                break;
              } catch {
                if (attempt < 2) {
                  await new Promise((r) => setTimeout(r, 2500));
                }
              }
            }

            if (!chunkSucceeded) {
              failedChunks.push(`${ch.start}–${ch.end}`);
            }
            doneCount += 1;
            setExtractProgress(`جاري استخراج ${doneCount} / ${chunks.length} دفعات...`);
          }
        };

        await Promise.all(Array.from({ length: Math.min(2, chunks.length) }, () => runWorker()));

        const wordMap = new Map<string, ExtractedVocabDraft>();
        const cardMap = new Map<string, ExtractedCardDraft>();
        const allQuestions: ExtractedQuestionDraft[] = [];
        const summaries: string[] = [];

        for (const item of results) {
          if (!item) continue;
          for (const w of item.vocab_words) {
            const raw = String(w.word || "").trim().toLowerCase();
            const key = `${w.source_page ?? 0}:${raw}`;
            if (raw && !wordMap.has(key)) wordMap.set(key, w);
          }
          for (const c of item.study_cards) {
            const raw = String(c.front || "").trim().toLowerCase();
            const key = `${c.source_page ?? 0}:${raw}`;
            if (raw && !cardMap.has(key)) cardMap.set(key, c);
          }
          for (const q of item.questions) allQuestions.push(q);
          if (item.summary_text) summaries.push(item.summary_text);
        }

        const extractedList = Array.from(wordMap.values());
        const extractedCards = Array.from(cardMap.values());
        setDraftWords(extractedList);
        setDraftCards(extractedCards);
        setDraftQuestions(allQuestions);
        setDraftSummary(summaries.join("\n"));

        if (failedChunks.length > 0 && extractedList.length === 0 && extractedCards.length === 0) {
          throw new Error(`تعذر استخراج الصفحات: ${failedChunks.join("، ")}`);
        }
        if (failedChunks.length > 0) {
          setExtractError(
            `تم استخراج باقي الصفحات بنجاح، وتعذرت الدفعات (${failedChunks.join("، ")}) بسبب ضغط مؤقت.`
          );
        }
        return;
      }

      const formData = new FormData();
      formData.append("folderId", targetFolderId);
      formData.append("questionCount", String(questionCount));

      if (inputType === "pdf") {
        if (!pdfFile) throw new Error("اختر ملف PDF أولاً");
        if (endPage - startPage + 1 > 15) {
          throw new Error("يُفضل استخراج حتى 15 صفحة في المرة الواحدة لضمان أفضل دقة وسرعة");
        }
        const sliced = await slicePdfPages(pdfFile, startPage, endPage);
        formData.append("files", sliced);
        formData.append("pageStart", String(startPage));
        formData.append("pageEnd", String(endPage));
        formData.append("mode", isEnglishFolder ? "english" : "subject");
      } else if (inputType === "images") {
        if (imageFiles.length === 0) throw new Error("اختر صورة واحدة على الأقل");
        for (const img of imageFiles) {
          const compressed = await compressImageFile(img);
          formData.append("files", compressed);
        }
        if (manualPage.trim()) {
          formData.append("pageStart", manualPage.trim());
          formData.append("pageEnd", manualPage.trim());
        }
        formData.append("mode", isEnglishFolder ? "english" : "subject");
      } else {
        if (!manualText.trim()) throw new Error("اكتب الكلمات أو نص الدرس أولاً");
        formData.append("text", manualText);
        if (manualPage.trim()) {
          formData.append("pageStart", manualPage.trim());
          formData.append("pageEnd", manualPage.trim());
        }
        formData.append(
          "mode",
          isEnglishFolder && manualMode === "enrich" ? "enrich" : isEnglishFolder ? "english" : "subject"
        );
      }

      const res = await fetch("/api/ai/extract", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل الاستخراج");

      setDraftWords(data.vocab_words || []);
      setDraftCards(data.study_cards || []);
      setDraftQuestions(data.questions || []);
      setDraftSummary(data.summary_text || "");
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : "حدث خطأ أثناء الاستخراج");
    } finally {
      setExtracting(false);
      setExtractProgress("");
    }
  };

  const handleSaveDraft = async () => {
    if (!targetFolderId) {
      setExtractError("يرجى اختيار المجلد المستهدف أولاً قبل الحفظ");
      return;
    }
    setSaving(true);
    setExtractError("");
    setSavedNotice("");
    setSavedLinkHref("");
    try {
      let wordsAdded = 0;
      let wordsSkipped = 0;
      let cardsAdded = 0;
      let cardsSkipped = 0;
      let questionsAdded = 0;

      if (draftWords.length > 0) {
        const res = await fetch("/api/words", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folder_id: targetFolderId,
            replaceSamePages,
            words: draftWords,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر حفظ الكلمات");
        wordsAdded = Number(data.count ?? 0);
        wordsSkipped = Number(data.skipped ?? 0);
      }

      if (draftCards.length > 0) {
        const res = await fetch("/api/cards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folder_id: targetFolderId,
            replaceSamePages,
            cards: draftCards,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر حفظ بطاقات المراجعة");
        cardsAdded = Number(data.count ?? 0);
        cardsSkipped = Number(data.skipped ?? 0);
      }

      if (draftQuestions.length > 0) {
        const res = await fetch("/api/questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folder_id: targetFolderId, questions: draftQuestions }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر حفظ الأسئلة");
        questionsAdded = Number(data.count ?? draftQuestions.length);
      }

      if (draftSummary.trim()) {
        await fetch("/api/sources", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folder_id: targetFolderId,
            source_name:
              inputType === "pdf" && pdfFile
                ? `${pdfFile.name} (ص ${startPage}-${endPage})`
                : inputType === "images"
                  ? `صور صفحات (${imageFiles.length})`
                  : "إدخال نصي",
            source_type: inputType === "images" ? "image" : inputType === "pdf" ? "pdf" : "text",
            summary_text: draftSummary,
          }),
        });
        if (inputType === "pdf" && pdfFile) void keepOriginalPdf(pdfFile, targetFolderId);
      }

      const savedPages = Array.from(
        new Set(
          [...draftWords, ...draftCards, ...draftQuestions]
            .map((it) => it.source_page)
            .filter((p): p is number => typeof p === "number" && p >= 1)
        )
      ).sort((a, b) => a - b);

      const folderLabel = selectedFolder?.name || "المجلد";
      const totalAdded = wordsAdded + cardsAdded + questionsAdded;
      const totalSkipped = wordsSkipped + cardsSkipped;
      const parts: string[] = [];
      if (wordsAdded > 0) parts.push(`${wordsAdded} كلمة جديدة`);
      if (cardsAdded > 0) parts.push(`${cardsAdded} بطاقة جديدة`);
      if (questionsAdded > 0) parts.push(`${questionsAdded} سؤال`);

      if (totalAdded > 0) {
        setSavedNotice(
          `تم حفظ ${parts.join(" و ")} في "${folderLabel}"` +
            (totalSkipped > 0 ? ` (وتم تخطي ${totalSkipped} موجودة مسبقاً على نفس الصفحة)` : "") +
            "."
        );
      } else {
        setSavedNotice(
          `جميع العناصر (${totalSkipped}) موجودة بالفعل في "${folderLabel}" على نفس الصفحة.`
        );
      }

      setSavedLinkHref(
        `/folder/${targetFolderId}${savedPages.length > 0 ? `?pages=${savedPages.join(",")}` : ""}`
      );
      setDraftWords([]);
      setDraftCards([]);
      setDraftQuestions([]);
      setDraftSummary("");
      await onSaved(targetFolderId);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : "خطأ في الحفظ");
    } finally {
      setSaving(false);
    }
  };

  const hasDraft = draftWords.length > 0 || draftCards.length > 0 || draftQuestions.length > 0;

  return (
    <div className="space-y-6">
      {!settings.hasGeminiKey && (
        <div className="p-4 rounded-2xl bg-[#E6A817]/15 border border-[#E6A817]/50 text-xs sm:text-sm font-bold text-[#7A5205]">
          تنبيه: لم يتم ضبط مفتاح Gemini API بعد. أضفه من تبويب &quot;الإعدادات&quot; أو ملف .env لتشغيل الاستخراج الذكي.
        </div>
      )}

      {/* Top Mode Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#F2EADB] p-1.5 rounded-2xl border border-[#E4D9C8]">
        {[
          { key: "book", label: "تقسيم كتاب PDF كامل", icon: BookCopy },
          { key: "pdf", label: "صفحات محددة من PDF", icon: FileText },
          { key: "images", label: "صور صفحات", icon: ImageIcon },
          { key: "manual", label: "كلمات / نص يدوي", icon: TypeIcon },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = inputType === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setInputType(tab.key as "book" | "pdf" | "images" | "manual")}
              className={`py-2.5 px-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs" : "text-[#5C6370]"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {inputType === "book" ? (
        <BookSplitterPanel
          folders={folders}
          initialFolderId={targetFolderId}
          onCompleted={async (folderId) => {
            await onSaved(folderId);
          }}
        />
      ) : (
        <>
          {/* Step 1: Target Folder + Input Source */}
          <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
                  1. اختر المجلد المستهدف لحفظ الدرس:
                </label>
                <select
                  value={targetFolderId}
                  onChange={(e) => setTargetFolderId(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none"
                >
                  {folders.map((f) => {
                    const pName = f.parent_id ? folderNameMap.get(f.parent_id) : undefined;
                    return (
                      <option key={f.id} value={f.id}>
                        {f.kind === "grade" ? "📁 " : f.kind === "subject" ? "📚 " : "📖 "}
                        {pName ? `${pName} / ${f.name}` : f.name}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
                  أو أنشئ درساً فرعياً جديداً سريعاً:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    placeholder="مثال: Unit 2 أو الدرس الثاني"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none"
                  />
                  <button
                    type="button"
                    disabled={creatingUnit || !newUnitName.trim()}
                    onClick={handleCreateInlineUnit}
                    className="tactile-btn tactile-btn-soft px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إنشاء</span>
                  </button>
                </div>
              </div>
            </div>

        {/* Source Content */}
        {inputType === "pdf" && (
          <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF6EE] border border-dashed border-[#CBBBA3] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm text-[#1F242B]">
                  اختر كتاب PDF (حتى لو كان كبيراً مثل 50+ ميجابايت)
                </div>
                <p className="text-xs text-[#5C6370]">
                  يتم قص الصفحات المختارة على جهازك قبل الرفع لتوفير الوقت والبيانات
                </p>
              </div>
              <label className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer text-center shrink-0">
                <span>{pdfFile ? "تغيير الملف" : "اختيار ملف PDF"}</span>
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => handlePdfPick(e.target.files?.[0])}
                />
              </label>
            </div>

            {pdfFile && pdfInfo && (
              <div className="p-3.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs font-bold text-[#146B5E]">
                  {pdfFile.name} — {pdfInfo.pageCount} صفحة ({pdfInfo.sizeMB} MB)
                </div>
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span>من صفحة</span>
                  <input
                    type="number"
                    min={1}
                    max={pdfInfo.pageCount}
                    value={startPage}
                    onChange={(e) => setStartPage(Math.max(1, Number(e.target.value)))}
                    className="w-16 px-2 py-1.5 rounded-lg bg-[#FAF6EE] border border-[#E4D9C8] text-center"
                  />
                  <span>إلى</span>
                  <input
                    type="number"
                    min={startPage}
                    max={pdfInfo.pageCount}
                    value={endPage}
                    onChange={(e) => setEndPage(Math.min(pdfInfo.pageCount, Number(e.target.value)))}
                    className="w-16 px-2 py-1.5 rounded-lg bg-[#FAF6EE] border border-[#E4D9C8] text-center"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {inputType === "images" && (
          <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF6EE] border border-dashed border-[#CBBBA3] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm text-[#1F242B]">
                  صوّر صفحات الكتاب بالموبايل أو ارفع صوراً (حتى 6 صور)
                </div>
                <p className="text-xs text-[#5C6370]">يتم ضغط الصور تلقائياً لرفع سريع</p>
              </div>
              <label className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer text-center shrink-0">
                <span>اختيار / تصوير صور</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => handleImagesPick(e.target.files)}
                />
              </label>
            </div>
            {imageFiles.length > 0 && (
              <div className="text-xs font-bold text-[#146B5E]">
                تم اختيار {imageFiles.length} صورة: {imageFiles.map((f) => f.name).join(" ، ")}
              </div>
            )}
            <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
              <label htmlFor="img-page-num">رقم الصفحة (اختياري):</label>
              <input
                id="img-page-num"
                type="number"
                min={1}
                max={5000}
                value={manualPage}
                onChange={(e) => setManualPage(e.target.value)}
                placeholder="مثال: 25"
                className="w-24 px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B] text-center"
              />
            </div>
          </div>
        )}

        {inputType === "manual" && (
          <div className="space-y-3">
            {selectedFolder?.subject_type === "english" && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={manualMode === "enrich"}
                    onChange={() => setManualMode("enrich")}
                    className="accent-[#2457A7]"
                  />
                  <span>قائمة كلمات إنجليزية (يكمّل AI المعنى والنطق والمثال)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={manualMode === "auto"}
                    onChange={() => setManualMode("auto")}
                    className="accent-[#2457A7]"
                  />
                  <span>نص درس كامل باللغة الإنجليزية</span>
                </label>
              </div>
            )}

            <textarea
              rows={5}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={
                selectedFolder?.subject_type === "english"
                  ? "اكتب الكلمات الإنجليزية كل كلمة في سطر، مثال:\nelephant\nbreakfast - وجبة الإفطار\nmountain\ndiscover"
                  : "الصق هنا ملخص الدرس أو الفقرة المراد استخراج البطاقات والأسئلة منها..."
              }
              className="w-full p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-medium outline-none focus:border-[#2457A7]"
            />

            <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
              <label htmlFor="manual-page-num">رقم الصفحة (اختياري):</label>
              <input
                id="manual-page-num"
                type="number"
                min={1}
                max={5000}
                value={manualPage}
                onChange={(e) => setManualPage(e.target.value)}
                placeholder="مثال: 25"
                className="w-24 px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B] text-center"
              />
            </div>
          </div>
        )}

        {/* Question count + Extract Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
            <span>عدد الأسئلة المولّدة:</span>
            <select
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"
            >
              <option value={4}>4 أسئلة</option>
              <option value={6}>6 أسئلة</option>
              <option value={10}>10 أسئلة</option>
              <option value={15}>15 سؤال</option>
            </select>
          </div>

          <button
            type="button"
            disabled={extracting}
            onClick={handleRunExtract}
            className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-55"
          >
            {extracting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{extractProgress || "جاري التحليل بالذكاء الاصطناعي..."}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>استخراج وتجهيز الدرس</span>
              </>
            )}
          </button>
        </div>

        {extractError && (
          <div className="p-3.5 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs sm:text-sm font-bold text-[#C93B3B]">
            {extractError}
          </div>
        )}

        {savedNotice && (
          <div className="p-3.5 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs sm:text-sm font-bold text-[#146B5E] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
            {savedLinkHref && (
              <Link
                href={savedLinkHref}
                className="px-3 py-1.5 rounded-xl bg-[#146B5E] text-[#FFFDF9] text-xs font-extrabold inline-flex items-center gap-1"
              >
                <span>فتح صفحة المذاكرة</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Step 2: Review & Edit Extracted Draft */}
      {hasDraft && (
        <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-5 border-2 border-[#146B5E]/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-[#1F242B]">
                مراجعة وتعديل النتائج قبل الحفظ
              </h3>
              <p className="text-xs text-[#5C6370]">
                تأكد من الكلمات أو الأسئلة وعدّل ما تريد ثم اضغط حفظ في:{" "}
                <strong className="text-[#1F242B]">{selectedFolder?.name}</strong>
              </p>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#1F242B] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={replaceSamePages}
                  onChange={(e) => setReplaceSamePages(e.target.checked)}
                  className="w-4 h-4 accent-[#C44A20]"
                />
                <span>استبدال كلمات نفس الصفحة القديمة (تنظيف وإعادة الحفظ)</span>
              </label>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDraft}
              className="tactile-btn tactile-btn-teal px-6 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "جاري الحفظ..." : "حفظ الكل في المجلد"}</span>
            </button>
          </div>

          {draftWords.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="font-bold text-sm text-[#2457A7]">
                الكلمات المستخرجة ({draftWords.length})
              </h4>
              <div className="space-y-2">
                {draftWords.map((w, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <div className="sm:col-span-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => speakEnglish(w.word, { accent: settings.ttsAccent })}
                        className="w-8 h-8 rounded-lg bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <input
                        type="text"
                        dir="ltr"
                        value={w.word}
                        onChange={(e) =>
                          setDraftWords((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, word: e.target.value } : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] font-english font-bold text-sm"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={w.meaning_ar}
                        onChange={(e) =>
                          setDraftWords((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, meaning_ar: e.target.value } : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        value={w.phonetic_ar}
                        onChange={(e) =>
                          setDraftWords((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, phonetic_ar: e.target.value } : item
                            )
                          )
                        }
                        placeholder="النطق"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        dir="ltr"
                        value={w.example_en}
                        onChange={(e) =>
                          setDraftWords((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, example_en: e.target.value } : item
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] font-english text-xs"
                      />
                    </div>
                    <div className="sm:col-span-1 flex items-center justify-end gap-1">
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        title="رقم الصفحة"
                        placeholder="ص"
                        value={w.source_page ?? ""}
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          const parsed = v ? Number(v) : null;
                          setDraftWords((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, source_page: parsed && Number.isFinite(parsed) ? parsed : null }
                                : item
                            )
                          );
                        }}
                        className="w-12 px-1.5 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold text-center"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftWords((prev) => prev.filter((_, i) => i !== idx))
                        }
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

          {draftCards.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="font-bold text-sm text-[#146B5E]">
                بطاقات المفاهيم ({draftCards.length})
              </h4>
              {draftCards.map((c, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex items-start justify-between gap-2"
                >
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={c.front}
                      onChange={(e) =>
                        setDraftCards((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, front: e.target.value } : item
                          )
                        )
                      }
                      className="sm:col-span-5 px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={c.back}
                      onChange={(e) =>
                        setDraftCards((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, back: e.target.value } : item
                          )
                        )
                      }
                      className="sm:col-span-5 px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      placeholder="ص"
                      title="رقم الصفحة"
                      value={c.source_page ?? ""}
                      onChange={(e) => {
                        const v = e.target.value.trim();
                        const parsed = v ? Number(v) : null;
                        setDraftCards((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, source_page: parsed && Number.isFinite(parsed) ? parsed : null }
                              : item
                          )
                        );
                      }}
                      className="sm:col-span-2 px-2 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold text-center"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftCards((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#C93B3B] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {draftQuestions.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="font-bold text-sm text-[#C44A20]">
                الأسئلة المقترحة ({draftQuestions.length})
              </h4>
              {draftQuestions.map((q, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex items-start justify-between gap-2"
                >
                  <div className="flex-1 space-y-1">
                    <input
                      type="text"
                      value={q.prompt}
                      onChange={(e) =>
                        setDraftQuestions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, prompt: e.target.value } : item
                          )
                        )
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
                    />
                    <div className="text-xs text-[#146B5E] font-bold">
                      الإجابة: {q.correct_answer}{" "}
                      {q.options.length > 0 && `| الخيارات: ${q.options.join(" ، ")}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftQuestions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1.5 text-[#C93B3B] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}
