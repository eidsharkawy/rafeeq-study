"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  FileText,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Volume2,
  ClipboardCheck,
} from "lucide-react";
import { keepOriginalPdf } from "@/lib/book-upload-client";
import { buildPageChunks, compressImageFile, inspectPdf, slicePdfPages } from "@/lib/pdf-client";
import { speakEnglish } from "@/lib/tts";
import type {
  ExtractedCardDraft,
  ExtractedQuestionDraft,
  ExtractedVocabDraft,
  Folder,
} from "@/lib/types";
import { useApp } from "./AppProvider";
import { OTHER_SOURCES_UNIT_NAME } from "@/lib/other-sources-core";

export function SourceImporter({
  folder,
  onSaved,
  defaultOtherSources = false,
}: {
  folder: Folder;
  onSaved: () => Promise<void> | void;
  /** Extra sources land in the standalone «المصادر الأخرى» unit by default. */
  defaultOtherSources?: boolean;
}) {
  const { settings } = useApp();
  const [inputType, setInputType] = useState<"pdf" | "images" | "manual">("pdf");
  const [questionCount, setQuestionCount] = useState(6);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfInfo, setPdfInfo] = useState<{ pageCount: number; sizeMB: number } | null>(null);
  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(5);

  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [manualText, setManualText] = useState("");
  const [manualMode, setManualMode] = useState<"enrich" | "auto">("enrich");
  const [manualPage, setManualPage] = useState("");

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
  const [destination, setDestination] = useState<"other" | "folder">(
    defaultOtherSources ? "other" : "folder"
  );

  const isEnglishFolder = folder.subject_type === "english";
  const hasDraft = draftWords.length > 0 || draftCards.length > 0 || draftQuestions.length > 0;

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
    setImageFiles(Array.from(list).slice(0, 6));
    setExtractError("");
  };

  const handleRunExtract = async () => {
    setExtracting(true);
    setExtractProgress("");
    setExtractError("");
    setSavedNotice("");

    try {
      if (inputType === "pdf" && isEnglishFolder && endPage - startPage + 1 > 4) {
        if (!pdfFile) throw new Error("اختر ملف PDF أولاً");
        if (endPage - startPage + 1 > 24) {
          throw new Error("يُفضل تحديد حتى 24 صفحة في المرة الواحدة");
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
                fd.append("folderId", folder.id);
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
                  vocab_words: data.vocab_words || [],
                  study_cards: data.study_cards || [],
                  questions: data.questions || [],
                  summary_text: data.summary_text || "",
                };
                chunkSucceeded = true;
                break;
              } catch (err) {
                if (attempt === 2) {
                  failedChunks.push(`${ch.start}-${ch.end}`);
                  console.error(err);
                }
              }
            }
            setExtractProgress(
              `جاري استخراج ${results.filter(Boolean).length} / ${chunks.length} دفعات...`
            );
            void chunkSucceeded;
          }
        };

        await Promise.all([runWorker(), runWorker()]);

        const wordMap = new Map<string, ExtractedVocabDraft>();
        const cardMap = new Map<string, ExtractedCardDraft>();
        const allQuestions: ExtractedQuestionDraft[] = [];
        const summaries: string[] = [];
        for (const r of results) {
          if (!r) continue;
          for (const w of r.vocab_words) {
            const key = w.word.trim().toLowerCase();
            if (key && !wordMap.has(key)) wordMap.set(key, w);
          }
          for (const c of r.study_cards) {
            const key = c.front.trim();
            if (key && !cardMap.has(key)) cardMap.set(key, c);
          }
          allQuestions.push(...r.questions);
          if (r.summary_text.trim()) summaries.push(r.summary_text.trim());
        }
        setDraftWords(Array.from(wordMap.values()));
        setDraftCards(Array.from(cardMap.values()));
        setDraftQuestions(allQuestions);
        setDraftSummary(summaries.join("\n"));

        if (failedChunks.length > 0 && wordMap.size === 0 && cardMap.size === 0) {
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
      formData.append("folderId", folder.id);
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

      const res = await fetch("/api/ai/extract", { method: "POST", body: formData });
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
    setSaving(true);
    setExtractError("");
    setSavedNotice("");
    try {
      // Extra sources go to «المصادر الأخرى» (created on first use); an explicit
      // choice keeps saving into this exact folder/lesson.
      let targetFolderId = folder.id;
      let targetName = folder.name;
      if (destination === "other") {
        const unitRes = await fetch(`/api/folders/${folder.id}/other-sources`, {
          method: "POST",
        });
        const unitData = await unitRes.json().catch(() => ({}));
        if (!unitRes.ok || !unitData.folder?.id) {
          throw new Error(unitData.error || "تعذر تجهيز وحدة المصادر الأخرى");
        }
        targetFolderId = unitData.folder.id;
        targetName = unitData.folder.name || OTHER_SOURCES_UNIT_NAME;
      }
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
        const srcRes = await fetch("/api/sources", {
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
        if (!srcRes.ok) {
          const data = await srcRes.json().catch(() => ({}));
          throw new Error(data.error || "تعذر حفظ مصدر الدرس");
        }
        if (inputType === "pdf" && pdfFile) void keepOriginalPdf(pdfFile, targetFolderId);
      }

      const totalAdded = wordsAdded + cardsAdded + questionsAdded;
      const totalSkipped = wordsSkipped + cardsSkipped;
      const parts: string[] = [];
      if (wordsAdded > 0) parts.push(`${wordsAdded} كلمة جديدة`);
      if (cardsAdded > 0) parts.push(`${cardsAdded} بطاقة جديدة`);
      if (questionsAdded > 0) parts.push(`${questionsAdded} سؤال`);

      if (totalAdded > 0) {
        setSavedNotice(
          `تم حفظ ${parts.join(" و ")} في "${targetName}"` +
            (totalSkipped > 0 ? ` (وتم تخطي ${totalSkipped} موجودة مسبقاً على نفس الصفحة)` : "") +
            "."
        );
      } else if (totalSkipped > 0) {
        setSavedNotice(`جميع العناصر (${totalSkipped}) موجودة بالفعل في "${targetName}" على نفس الصفحة.`);
      } else if (draftSummary.trim()) {
        setSavedNotice(`تم حفظ ملخص المصدر في "${targetName}".`);
      }

      setDraftWords([]);
      setDraftCards([]);
      setDraftQuestions([]);
      setDraftSummary("");
      await onSaved();
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : "خطأ في الحفظ");
    } finally {
      setSaving(false);
    }
  };

  const tabs = useMemo(
    () =>
      [
        { key: "pdf" as const, label: "صفحات من PDF", icon: FileText },
        { key: "images" as const, label: "صور صفحات", icon: ImageIcon },
        { key: "manual" as const, label: "كلمات / نص", icon: TypeIcon },
      ],
    []
  );

  return (
    <div className="space-y-5">
      {defaultOtherSources && (
        <div className="rounded-2xl bg-[#146B5E]/5 border border-[#146B5E]/25 p-3 space-y-2">
          <label htmlFor={`source-destination-${folder.id}`} className="block text-xs font-extrabold text-[#1F242B]">
            المصدر الإضافي ده يروح فين؟
          </label>
          <select
            id={`source-destination-${folder.id}`}
            value={destination}
            onChange={(e) => setDestination(e.target.value as "other" | "folder")}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#E4D9C8] text-sm font-bold"
          >
            <option value="other">{OTHER_SOURCES_UNIT_NAME} (وحدة إضافية داخل الكتاب)</option>
            <option value="folder">الدرس/المادة دي نفسها: {folder.name}</option>
          </select>
          <p className="text-[11px] text-[#5C6370]">
            الافتراضي «{OTHER_SOURCES_UNIT_NAME}» عشان الطالب يركز على المصادر الإضافية لوحدها من غير ما تتدمج في وحدات الكتاب الأصلية.
          </p>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 bg-[#F2EADB] p-1.5 rounded-2xl border border-[#E4D9C8]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = inputType === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setInputType(tab.key)}
              className={`min-h-[44px] py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs" : "text-[#5C6370]"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {inputType === "pdf" && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF6EE] border border-dashed border-[#CBBBA3] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-bold text-sm text-[#1F242B]">اختر كتاب PDF</div>
              <p className="text-xs text-[#5C6370]">
                يتم قص الصفحات المختارة على جهازك قبل الرفع لتوفير الوقت والبيانات
              </p>
            </div>
            <label className="tactile-btn tactile-btn-soft min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer text-center shrink-0 inline-flex items-center">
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
                  className="w-16 min-h-[44px] px-2 py-1.5 rounded-lg bg-[#FAF6EE] border border-[#E4D9C8] text-center"
                />
                <span>إلى</span>
                <input
                  type="number"
                  min={startPage}
                  max={pdfInfo.pageCount}
                  value={endPage}
                  onChange={(e) => setEndPage(Math.min(pdfInfo.pageCount, Number(e.target.value)))}
                  className="w-16 min-h-[44px] px-2 py-1.5 rounded-lg bg-[#FAF6EE] border border-[#E4D9C8] text-center"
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
                صوّر صفحات الكتاب أو ارفع صوراً (حتى 6 صور)
              </div>
              <p className="text-xs text-[#5C6370]">يتم ضغط الصور تلقائياً لرفع سريع</p>
            </div>
            <label className="tactile-btn tactile-btn-soft min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer text-center shrink-0 inline-flex items-center">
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
            <label htmlFor={`img-page-${folder.id}`}>رقم الصفحة (اختياري):</label>
            <input
              id={`img-page-${folder.id}`}
              type="number"
              min={1}
              max={5000}
              value={manualPage}
              onChange={(e) => setManualPage(e.target.value)}
              placeholder="مثال: 25"
              className="w-24 min-h-[44px] px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B] text-center"
            />
          </div>
        </div>
      )}

      {inputType === "manual" && (
        <div className="space-y-3">
          {isEnglishFolder && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
              <label className="flex items-center gap-1.5 min-h-[44px] cursor-pointer">
                <input
                  type="radio"
                  checked={manualMode === "enrich"}
                  onChange={() => setManualMode("enrich")}
                  className="accent-[#2457A7] w-4 h-4"
                />
                <span>قائمة كلمات إنجليزية (يكمّل AI المعنى والنطق والمثال)</span>
              </label>
              <label className="flex items-center gap-1.5 min-h-[44px] cursor-pointer">
                <input
                  type="radio"
                  checked={manualMode === "auto"}
                  onChange={() => setManualMode("auto")}
                  className="accent-[#2457A7] w-4 h-4"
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
              isEnglishFolder
                ? "اكتب الكلمات الإنجليزية كل كلمة في سطر، مثال:\nelephant\nbreakfast - وجبة الإفطار\nmountain"
                : "الصق هنا ملخص الدرس أو الفقرة المراد استخراج البطاقات والأسئلة منها..."
            }
            className="w-full p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-medium outline-none focus:border-[#2457A7]"
          />
          <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
            <label htmlFor={`manual-page-${folder.id}`}>رقم الصفحة (اختياري):</label>
            <input
              id={`manual-page-${folder.id}`}
              type="number"
              min={1}
              max={5000}
              value={manualPage}
              onChange={(e) => setManualPage(e.target.value)}
              placeholder="مثال: 25"
              className="w-24 min-h-[44px] px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B] text-center"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
          <span>عدد الأسئلة المولّدة:</span>
          <select
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"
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
          className="tactile-btn tactile-btn-primary min-h-[44px] px-6 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-55"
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
        <div className="p-3.5 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs sm:text-sm font-bold text-[#146B5E] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {hasDraft && (
        <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-5 border-2 border-[#146B5E]/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2"><ClipboardCheck className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> مراجعة وتعديل النتائج قبل الحفظ</h3>
              <p className="text-xs text-[#5C6370]">
                تأكد من الكلمات أو الأسئلة وعدّل ما تريد ثم احفظ في:{" "}
                <strong className="text-[#1F242B]">
                  {destination === "other" ? OTHER_SOURCES_UNIT_NAME : folder.name}
                </strong>
              </p>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#1F242B] cursor-pointer pt-1 min-h-[44px]">
                <input
                  type="checkbox"
                  checked={replaceSamePages}
                  onChange={(e) => setReplaceSamePages(e.target.checked)}
                  className="w-4 h-4 accent-[#E05A2B]"
                />
                <span>استبدال كلمات نفس الصفحة القديمة</span>
              </label>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDraft}
              className="tactile-btn tactile-btn-teal min-h-[44px] px-6 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "جاري الحفظ..." : "حفظ الكل في المجلد"}</span>
            </button>
          </div>

          {draftWords.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="font-bold text-sm text-[#2457A7]">الكلمات المستخرجة ({draftWords.length})</h4>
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
                        className="w-11 h-11 rounded-lg bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label={`نطق ${w.word}`}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <input
                        type="text"
                        dir="ltr"
                        value={w.word}
                        onChange={(e) =>
                          setDraftWords((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, word: e.target.value } : item))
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
                    <div className="sm:col-span-5">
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
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setDraftWords((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 min-h-[44px] p-1.5 text-[#C93B3B] cursor-pointer inline-flex items-center justify-center"
                      aria-label="حذف الكلمة"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {draftCards.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="font-bold text-sm text-[#146B5E]">بطاقات المراجعة ({draftCards.length})</h4>
              {draftCards.map((c, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex items-start justify-between gap-2"
                >
                  <div className="flex-1 space-y-1">
                    <input
                      type="text"
                      value={c.front}
                      onChange={(e) =>
                        setDraftCards((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, front: e.target.value } : item))
                        )
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
                    />
                    <textarea
                      rows={2}
                      value={c.back}
                      onChange={(e) =>
                        setDraftCards((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, back: e.target.value } : item))
                        )
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftCards((prev) => prev.filter((_, i) => i !== idx))}
                    className="min-h-[44px] p-1.5 text-[#C93B3B] cursor-pointer"
                    aria-label="حذف البطاقة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {draftQuestions.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="font-bold text-sm text-[#C44A20]">الأسئلة المقترحة ({draftQuestions.length})</h4>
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
                          prev.map((item, i) => (i === idx ? { ...item, prompt: e.target.value } : item))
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
                    onClick={() => setDraftQuestions((prev) => prev.filter((_, i) => i !== idx))}
                    className="min-h-[44px] p-1.5 text-[#C93B3B] cursor-pointer"
                    aria-label="حذف السؤال"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
