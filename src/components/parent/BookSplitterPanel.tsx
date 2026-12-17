"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  FolderPlus,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  StopCircle,
  Trash2,
} from "lucide-react";
import {
  buildPageChunks,
  inspectPdf,
  slicePdfPages,
  sliceSpecificPages,
} from "@/lib/pdf-client";
import type {
  BookAnalysisResult,
  BookUnitPlan,
  ExtractedCardDraft,
  ExtractedQuestionDraft,
  ExtractedVocabDraft,
  FolderWithStats,
  SubjectType,
} from "@/lib/types";
import { keepOriginalPdf } from "@/lib/book-upload-client";
import { SUBJECT_META } from "../SubjectBadge";
import { normalizeBookName } from "@/lib/book-selection-core";
import { useApp } from "../AppProvider";

export interface SubLessonTarget {
  folderId: string;
  startPage: number;
  endPage: number;
  printedStart: number;
  printedEnd: number;
}

interface UnitQueueStatus {
  status: "pending" | "running" | "done" | "partial" | "error";
  chunkCurrent?: number;
  chunkTotal?: number;
  wordsSaved?: number;
  cardsSaved?: number;
  questionsSaved?: number;
  folderId?: string;
  subLessons?: SubLessonTarget[];
  failedRanges?: Array<{ start: number; end: number }>;
  error?: string;
}

export function resolveSubLessonFolderId(
  subLessons: SubLessonTarget[] | undefined,
  unitFolderId: string,
  itemSourcePage: number | null | undefined,
  chunkStart: number,
  chunkEnd: number,
  pageOffset: number
): string {
  if (!subLessons || subLessons.length === 0) return unitFolderId;

  const sorted = [...subLessons].sort((a, b) => a.printedStart - b.printedStart);

  if (typeof itemSourcePage === "number" && Number.isFinite(itemSourcePage) && itemSourcePage > 0) {
    const directPrinted = sorted.find(
      (l) => l.printedStart <= itemSourcePage && itemSourcePage <= l.printedEnd
    );
    if (directPrinted) return directPrinted.folderId;

    if (pageOffset !== 0) {
      const directPdf = sorted.find(
        (l) => l.startPage <= itemSourcePage && itemSourcePage <= l.endPage
      );
      if (directPdf) return directPdf.folderId;
    }

    // Small leading grace (e.g., unit opener page 5 when Lesson 1 starts on page 6)
    if (itemSourcePage >= sorted[0].printedStart - 2 && itemSourcePage < sorted[0].printedStart) {
      return sorted[0].folderId;
    }

    // Gap between consecutive lessons -> assign to the earlier lesson
    for (let i = 0; i < sorted.length - 1; i++) {
      if (sorted[i].printedEnd < itemSourcePage && itemSourcePage < sorted[i + 1].printedStart) {
        return sorted[i].folderId;
      }
    }

    // End-of-unit review pages (after the last lesson's end) stay in the parent unit folder
    return unitFolderId;
  }

  // Fallback when source_page is absent: match chunk midpoint against PDF page bounds
  const mid = Math.round((chunkStart + chunkEnd) / 2);
  const byMid = sorted.find((l) => l.startPage <= mid && mid <= l.endPage);
  return byMid ? byMid.folderId : unitFolderId;
}

export function BookSplitterPanel({
  folders,
  initialFolderId,
  onCompleted,
}: {
  folders: FolderWithStats[];
  initialFolderId: string;
  onCompleted: (folderId: string) => Promise<void>;
}) {
  const { activeChild, scienceLabEnabled } = useApp();
  // File & Analysis State
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfInfo, setPdfInfo] = useState<{ pageCount: number; sizeMB: number } | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");
  const [tocNotice, setTocNotice] = useState("");

  // Blueprint State (Stage 2)
  const [hasBlueprint, setHasBlueprint] = useState(false);
  const [bookTitle, setBookTitle] = useState("");
  const [subjectType, setSubjectType] = useState<SubjectType>("english");
  const [gradeLevel, setGradeLevel] = useState("الصف الرابع الابتدائي");
  const [destMode, setDestMode] = useState<"new_subject" | "existing_folder">("new_subject");
  const [parentGradeId, setParentGradeId] = useState<string>(
    () => folders.find((f) => f.kind === "grade")?.id || ""
  );
  const [existingFolderId, setExistingFolderId] = useState<string>(
    () =>
      initialFolderId ||
      folders.find((f) => f.kind === "subject")?.id ||
      folders[0]?.id ||
      ""
  );
  const [units, setUnits] = useState<BookUnitPlan[]>([]);
  const [createSubLessons, setCreateSubLessons] = useState(true);
  const [questionsPerChunk, setQuestionsPerChunk] = useState(4);
  const [chunkSize, setChunkSize] = useState(4);
  const [customChunkEdited, setCustomChunkEdited] = useState(false);
  const [pageOffset, setPageOffset] = useState(0);

  // Queue State (Stage 3)
  const [runningQueue, setRunningQueue] = useState(false);
  const [createdBookFolderId, setCreatedBookFolderId] = useState<string | null>(null);
  const [unitStatuses, setUnitStatuses] = useState<Record<string, UnitQueueStatus>>({});
  const cancelRequestedRef = useRef(false);
  const activeAbortRef = useRef<AbortController | null>(null);

  const anyUnitHasLessons = useMemo(
    () => units.some((u) => Array.isArray(u.lessons) && u.lessons.length > 0),
    [units]
  );

  const selectedUnits = useMemo(() => units.filter((u) => u.selected), [units]);

  // A second book for the same subject is saved as its own independent book,
  // but it must carry a distinct name so students can tell the books apart
  // in «اختيار كتبي» (e.g. «العلوم — الامتحان» vs «العلوم — الأضواء»).
  const duplicateBookName = useMemo(() => {
    if (destMode !== "new_subject" || createdBookFolderId) return null;
    const key = normalizeBookName(bookTitle);
    if (!key) return null;
    const hit = folders.find(
      (f) =>
        f.kind === "subject" &&
        (f.parent_id || null) === (parentGradeId || null) &&
        normalizeBookName(f.name) === key
    );
    return hit ? hit.name : null;
  }, [destMode, createdBookFolderId, bookTitle, folders, parentGradeId]);

  const handlePickPdf = async (file: File | undefined) => {
    if (!file) return;
    setPdfFile(file);
    setAnalyzeError("");
    setTocNotice("");
    setHasBlueprint(false);
    setUnits([]);
    setUnitStatuses({});
    setCreatedBookFolderId(null);

    try {
      const info = await inspectPdf(file);
      setPdfInfo(info);
    } catch {
      setPdfInfo(null);
      setAnalyzeError("تعذر قراءة ملف PDF. تأكد أنه ملف PDF سليم وغير محمي بكلمة مرور.");
    }
  };

  const runAnalysisCall = async (
    file: File,
    totalPages: number,
    pageNums: number[],
    suffix: string
  ): Promise<BookAnalysisResult> => {
    const sliced = await sliceSpecificPages(file, pageNums, suffix);
    const form = new FormData();
    form.append("file", sliced);
    form.append("totalPages", String(totalPages));
    form.append("pickedPages", pageNums.join(","));
    form.append("bookName", file.name);

    const res = await fetch("/api/ai/analyze-book", {
      method: "POST",
      body: form,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "تعذر تحليل فهرس الكتاب");
    }
    return data as BookAnalysisResult;
  };

  const buildFallbackSections = (totalPages: number): BookUnitPlan[] => {
    const step = 25;
    const list: BookUnitPlan[] = [];
    for (let p = 1, idx = 1; p <= totalPages; p += step, idx++) {
      list.push({
        id: `u-${idx}-${Date.now()}`,
        title: `القسم ${idx} (ص ${p}–${Math.min(totalPages, p + step - 1)})`,
        start_page: p,
        end_page: Math.min(totalPages, p + step - 1),
        selected: true,
      });
    }
    return list;
  };

  const handleAnalyzeBook = async () => {
    if (!pdfFile || !pdfInfo) return;
    setAnalyzing(true);
    setAnalyzeError("");
    setTocNotice("");

    try {
      const total = pdfInfo.pageCount;
      const firstPick = Array.from({ length: Math.min(8, total) }, (_, i) => i + 1);
      let result = await runAnalysisCall(pdfFile, total, firstPick, "toc1");

      // Second pass if TOC wasn't in pages 1..8 (common in Arabic textbooks or late TOCs)
      if ((!result.toc_found || result.units.length === 0) && total > 10) {
        const midPages = Array.from(
          { length: Math.max(0, Math.min(14, total) - 8) },
          (_, i) => 9 + i
        );
        const tailStart = Math.max(15, total - 3);
        const tailPages = Array.from(
          { length: Math.max(0, total - tailStart + 1) },
          (_, i) => tailStart + i
        );
        const secondPick = [...midPages, ...tailPages];
        if (secondPick.length > 0) {
          const secondResult = await runAnalysisCall(pdfFile, total, secondPick, "toc2");
          if (secondResult.units.length > result.units.length || secondResult.toc_found) {
            result = secondResult;
          }
        }
      }

      setBookTitle(result.book_title || pdfFile.name.replace(/\.pdf$/i, ""));
      const detectedSubj = result.detected_subject || "english";
      setSubjectType(detectedSubj);
      setPageOffset(Number(result.page_offset || 0));
      if (!customChunkEdited) {
        setChunkSize(detectedSubj === "english" ? 4 : 8);
      }
      if (result.detected_grade) {
        setGradeLevel(result.detected_grade);
      }

      if (result.units.length > 0) {
        setUnits(
          result.units.map((u, idx) => ({
            id: `u-${idx + 1}-${Date.now()}`,
            title: u.title,
            start_page: u.start_page,
            end_page: u.end_page,
            selected: true,
            lessons: u.lessons || [],
          }))
        );
        const fixes = (result.issues || []).length;
        const reviewPages = (result.review_ranges || [])
          .map((r) => `${r.start_page}-${r.end_page}`)
          .join("، ");
        setTocNotice(
          `${result.cached ? "استخدمنا فهرس الكتاب المحفوظ" : `تم اكتشاف ${result.units.length} وحدة/فصل من الفهرس بنجاح`}.` +
            (fixes > 0 ? ` الفحص التلقائي ظبط ${fixes} حدود (تداخل وحدات أو صفحات مراجعة).` : "") +
            (reviewPages ? ` صفحات المراجعة/الامتحانات (${reviewPages}) مش داخلة في أي وحدة.` : "") +
            " راجع أرقام الصفحات أو عدّلها قبل البدء."
        );
      } else {
        setUnits(buildFallbackSections(total));
        setTocNotice(
          "لم يُعثر على فهرس واضح في الصفحات الأولى؛ تم تقسيم الكتاب لأقسام من 25 صفحة يمكنك تعديل عناوينها وحدودها."
        );
      }

      setHasBlueprint(true);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "فشل تحليل الكتاب");
    } finally {
      setAnalyzing(false);
    }
  };

  const applyGlobalOffset = (delta: number) => {
    if (!pdfInfo) return;
    const maxP = pdfInfo.pageCount;
    setPageOffset((p) => p + delta);
    setUnits((prev) =>
      prev.map((u) => {
        const s = Math.max(1, Math.min(maxP, u.start_page + delta));
        const e = Math.max(s, Math.min(maxP, u.end_page + delta));
        return {
          ...u,
          start_page: s,
          end_page: e,
          lessons: u.lessons?.map((l) => {
            const ls = Math.max(s, Math.min(e, l.start_page + delta));
            const le = Math.max(ls, Math.min(e, l.end_page + delta));
            return { ...l, start_page: ls, end_page: le };
          }),
        };
      })
    );
  };

  const addCustomUnit = () => {
    const maxP = pdfInfo?.pageCount || 100;
    const lastEnd = units[units.length - 1]?.end_page || 0;
    const s = Math.min(maxP, lastEnd + 1);
    const e = Math.min(maxP, s + 19);
    setUnits((prev) => [
      ...prev,
      {
        id: `u-custom-${Date.now()}`,
        title: `وحدة جديدة ${prev.length + 1}`,
        start_page: s,
        end_page: e,
        selected: true,
      },
    ]);
  };

  const resolveBookContainerFolder = async (): Promise<string> => {
    if (createdBookFolderId) return createdBookFolderId;

    if (destMode === "existing_folder" && existingFolderId) {
      setCreatedBookFolderId(existingFolderId);
      return existingFolderId;
    }

    const metaColor = SUBJECT_META[subjectType]?.color || "#2457A7";
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: bookTitle.trim() || "كتاب دراسي جديد",
        kind: "subject",
        parent_id: parentGradeId || null,
        child_id: activeChild?.id,
        subject_type: subjectType,
        grade_level: gradeLevel,
        color: metaColor,
        description: pdfFile ? `مقسم تلقائياً من ${pdfFile.name}` : "",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "تعذر إنشاء مجلد الكتاب");
    setCreatedBookFolderId(data.folder.id);
    return data.folder.id;
  };

  const extractChunkWithRetry = async (
    unitFolderId: string,
    chunk: { start: number; end: number },
    qCountForChunk: number,
    unitAbort: AbortController
  ) => {
    if (!pdfFile) throw new Error("ملف PDF غير محدد");
    const slicedPdf = await slicePdfPages(pdfFile, chunk.start, chunk.end);
    let lastErr: unknown;

    for (let attempt = 1; attempt <= 2; attempt++) {
      if (cancelRequestedRef.current || unitAbort.signal.aborted) {
        throw new Error("تم إيقاف الاستخراج");
      }

      const formData = new FormData();
      formData.append("folderId", unitFolderId);
      formData.append("mode", subjectType === "english" ? "english" : "subject");
      formData.append("questionCount", String(qCountForChunk));
      formData.append("pageStart", String(chunk.start));
      formData.append("pageEnd", String(chunk.end));
      formData.append("pageOffset", String(pageOffset));
      formData.append("files", slicedPdf);

      const reqAbort = new AbortController();
      const onUnitAbort = () => reqAbort.abort();
      unitAbort.signal.addEventListener("abort", onUnitAbort, { once: true });
      const timer = setTimeout(() => reqAbort.abort(), 100000);

      try {
        const exRes = await fetch("/api/ai/extract", {
          method: "POST",
          body: formData,
          signal: reqAbort.signal,
        });
        const exData = await exRes.json();
        if (!exRes.ok) {
          throw new Error(exData.error || `فشل استخراج الصفحات ${chunk.start}-${chunk.end}`);
        }
        return {
          vocab_words: (exData.vocab_words || []) as ExtractedVocabDraft[],
          study_cards: (exData.study_cards || []) as ExtractedCardDraft[],
          questions: (exData.questions || []) as ExtractedQuestionDraft[],
          summary_text: String(exData.summary_text || ""),
        };
      } catch (err) {
        lastErr = err;
        if (cancelRequestedRef.current || unitAbort.signal.aborted) {
          throw new Error("تم إيقاف الاستخراج");
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 2500));
        }
      } finally {
        clearTimeout(timer);
        unitAbort.signal.removeEventListener("abort", onUnitAbort);
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new Error(`تعذر استخراج الصفحات ${chunk.start}-${chunk.end}`);
  };

  const processSingleUnit = async (
    unit: BookUnitPlan,
    parentBookId: string,
    extractWithAi: boolean,
    onlyRanges?: Array<{ start: number; end: number }>
  ) => {
    if (!pdfFile) return;

    const prevStatus = unitStatuses[unit.id];
    const baseWordsSaved = onlyRanges ? Number(prevStatus?.wordsSaved || 0) : 0;
    const baseCardsSaved = onlyRanges ? Number(prevStatus?.cardsSaved || 0) : 0;
    const baseQuestionsSaved = onlyRanges ? Number(prevStatus?.questionsSaved || 0) : 0;

    setUnitStatuses((prev) => ({
      ...prev,
      [unit.id]: {
        status: "running",
        folderId: prev[unit.id]?.folderId,
        subLessons: prev[unit.id]?.subLessons,
        chunkCurrent: 0,
        chunkTotal: onlyRanges ? onlyRanges.length : 0,
        wordsSaved: baseWordsSaved,
        cardsSaved: baseCardsSaved,
        questionsSaved: baseQuestionsSaved,
      },
    }));

    const unitAbort = new AbortController();
    activeAbortRef.current = unitAbort;

    try {
      const metaColor = SUBJECT_META[subjectType]?.color || "#2457A7";

      // 1. Create unit folder if not created already
      let unitFolderId = prevStatus?.folderId;
      const subLessons: SubLessonTarget[] = [...(prevStatus?.subLessons || [])];
      if (!unitFolderId) {
        const folderRes = await fetch("/api/folders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: unit.title.trim(),
            kind: "unit",
            parent_id: parentBookId,
            child_id: activeChild?.id,
            subject_type: subjectType,
            grade_level: gradeLevel,
            color: metaColor,
            description: `الصفحات ${unit.start_page} إلى ${unit.end_page}`,
          }),
        });
        const folderData = await folderRes.json();
        if (!folderRes.ok) throw new Error(folderData.error || "تعذر إنشاء مجلد الوحدة");
        unitFolderId = folderData.folder.id as string;

        if (createSubLessons && unit.lessons && unit.lessons.length > 0) {
          for (const lesson of unit.lessons) {
            const printedStart = Math.max(1, lesson.start_page - pageOffset);
            const printedEnd = Math.max(printedStart, lesson.end_page - pageOffset);
            const lRes = await fetch("/api/folders", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                name: lesson.title.trim(),
                kind: "unit",
                parent_id: unitFolderId,
                child_id: activeChild?.id,
                subject_type: subjectType,
                grade_level: gradeLevel,
                color: metaColor,
                description: `الصفحات ${printedStart}–${printedEnd}`,
              }),
            });
            if (lRes.ok) {
              const lData = await lRes.json();
              if (lData.folder?.id) {
                subLessons.push({
                  folderId: lData.folder.id as string,
                  startPage: lesson.start_page,
                  endPage: lesson.end_page,
                  printedStart,
                  printedEnd,
                });
              }
            }
          }
        }
      }

      if (!extractWithAi) {
        setUnitStatuses((prev) => ({
          ...prev,
          [unit.id]: {
            status: "done",
            folderId: unitFolderId,
            subLessons,
            wordsSaved: 0,
            cardsSaved: 0,
            questionsSaved: 0,
          },
        }));
        return;
      }

      // 2. Chunk unit pages & extract incrementally (concurrency = 2, progressive DB persistence)
      const chunks =
        onlyRanges && onlyRanges.length > 0
          ? onlyRanges
          : buildPageChunks(unit.start_page, unit.end_page, chunkSize);
      const qCountForChunk = questionsPerChunk;

      let completedChunks = 0;
      let nextChunkIdx = 0;
      let totalWordsSaved = baseWordsSaved;
      let totalCardsSaved = baseCardsSaved;
      let totalQuestionsSaved = baseQuestionsSaved;
      const seenWords = new Set<string>();
      const seenCards = new Set<string>();
      const failedRanges: Array<{ start: number; end: number }> = [];
      const summaries: Array<{ idx: number; text: string }> = [];
      let lastChunkError = "";

      const concurrency = Math.min(2, chunks.length);

      setUnitStatuses((prev) => ({
        ...prev,
        [unit.id]: {
          status: "running",
          folderId: unitFolderId,
          subLessons,
          chunkCurrent: 0,
          chunkTotal: chunks.length,
          wordsSaved: totalWordsSaved,
          cardsSaved: totalCardsSaved,
          questionsSaved: totalQuestionsSaved,
        },
      }));

      const groupByTargetFolder = <T extends { source_page?: number | null }>(
        items: T[],
        chunk: { start: number; end: number }
      ): Array<[string, T[]]> => {
        const grouped = new Map<string, T[]>();
        for (const item of items) {
          const targetId = resolveSubLessonFolderId(
            subLessons,
            unitFolderId as string,
            item.source_page,
            chunk.start,
            chunk.end,
            pageOffset
          );
          const bucket = grouped.get(targetId);
          if (bucket) bucket.push(item);
          else grouped.set(targetId, [item]);
        }
        return Array.from(grouped.entries());
      };

      const runChunkWorker = async () => {
        while (true) {
          if (cancelRequestedRef.current) break;
          const cIdx = nextChunkIdx++;
          if (cIdx >= chunks.length) break;

          const chunk = chunks[cIdx];

          try {
            const exData = await extractChunkWithRetry(
              unitFolderId as string,
              chunk,
              qCountForChunk,
              unitAbort
            );

            const newWords: ExtractedVocabDraft[] = [];
            for (const w of exData.vocab_words) {
              const rawWord = String(w.word || "").trim().toLowerCase();
              const key = `${w.source_page ?? 0}:${rawWord}`;
              if (rawWord && !seenWords.has(key)) {
                seenWords.add(key);
                newWords.push(w);
              }
            }

            const newCards: ExtractedCardDraft[] = [];
            for (const c of exData.study_cards) {
              const rawFront = String(c.front || "").trim().toLowerCase();
              const key = `${c.source_page ?? 0}:${rawFront}`;
              if (rawFront && !seenCards.has(key)) {
                seenCards.add(key);
                newCards.push(c);
              }
            }

            for (const [targetFolderId, bucketWords] of groupByTargetFolder(newWords, chunk)) {
              const wRes = await fetch("/api/words", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ folder_id: targetFolderId, words: bucketWords }),
              });
              if (wRes.ok) {
                const wJson = await wRes.json();
                totalWordsSaved += Number(wJson.count ?? bucketWords.length);
              }
            }

            for (const [targetFolderId, bucketCards] of groupByTargetFolder(newCards, chunk)) {
              const cRes = await fetch("/api/cards", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ folder_id: targetFolderId, cards: bucketCards }),
              });
              if (cRes.ok) {
                const cJson = await cRes.json();
                totalCardsSaved += Number(cJson.count ?? bucketCards.length);
              }
            }

            for (const [targetFolderId, bucketQs] of groupByTargetFolder(exData.questions, chunk)) {
              const qRes = await fetch("/api/questions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ folder_id: targetFolderId, questions: bucketQs }),
              });
              if (qRes.ok) {
                const qJson = await qRes.json();
                totalQuestionsSaved += Number(qJson.count ?? bucketQs.length);
              }
            }

            if (exData.summary_text) {
              summaries.push({
                idx: cIdx,
                text: `(ص ${chunk.start}-${chunk.end}): ${exData.summary_text}`,
              });
            }
          } catch (err) {
            failedRanges.push({ start: chunk.start, end: chunk.end });
            if (!cancelRequestedRef.current) {
              lastChunkError =
                err instanceof Error ? err.message : `فشل استخراج ص ${chunk.start}-${chunk.end}`;
            }
          } finally {
            completedChunks += 1;
            setUnitStatuses((prev) => ({
              ...prev,
              [unit.id]: {
                status: "running",
                folderId: unitFolderId,
                subLessons,
                chunkCurrent: completedChunks,
                chunkTotal: chunks.length,
                wordsSaved: totalWordsSaved,
                cardsSaved: totalCardsSaved,
                questionsSaved: totalQuestionsSaved,
              },
            }));
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => runChunkWorker()));

      // Collect any unstarted chunks if cancelled mid-unit
      if (cancelRequestedRef.current) {
        const startedOrQueued = Math.min(chunks.length, nextChunkIdx);
        for (let rem = startedOrQueued; rem < chunks.length; rem++) {
          failedRanges.push({ start: chunks[rem].start, end: chunks[rem].end });
        }
      }

      if (summaries.length > 0) {
        summaries.sort((a, b) => a.idx - b.idx);
        await fetch("/api/sources", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folder_id: unitFolderId,
            source_name: `${pdfFile.name} (ص ${unit.start_page}-${unit.end_page})`,
            source_type: "pdf",
            summary_text: summaries.map((s) => s.text).join("\n"),
          }),
        });
        void keepOriginalPdf(pdfFile, unitFolderId);
      }

      const sortedFailed = [...failedRanges].sort((a, b) => a.start - b.start);
      const savedSomething = totalWordsSaved + totalCardsSaved + totalQuestionsSaved > 0;

      if (sortedFailed.length === 0 && !cancelRequestedRef.current) {
        setUnitStatuses((prev) => ({
          ...prev,
          [unit.id]: {
            status: "done",
            folderId: unitFolderId,
            subLessons,
            wordsSaved: totalWordsSaved,
            cardsSaved: totalCardsSaved,
            questionsSaved: totalQuestionsSaved,
          },
        }));
      } else if (savedSomething) {
        const rangeLabels = sortedFailed
          .map((r) => (r.start === r.end ? `${r.start}` : `${r.start}–${r.end}`))
          .join("، ");
        setUnitStatuses((prev) => ({
          ...prev,
          [unit.id]: {
            status: "partial",
            folderId: unitFolderId,
            subLessons,
            wordsSaved: totalWordsSaved,
            cardsSaved: totalCardsSaved,
            questionsSaved: totalQuestionsSaved,
            failedRanges: sortedFailed,
            error: cancelRequestedRef.current
              ? `تم الإيقاف وحفظ المكتمل • متبقي ص: ${rangeLabels}`
              : `تم الحفظ جزئياً • تعذرت الصفحات: ${rangeLabels}`,
          },
        }));
      } else {
        setUnitStatuses((prev) => ({
          ...prev,
          [unit.id]: {
            status: "error",
            folderId: unitFolderId,
            subLessons,
            failedRanges: sortedFailed,
            error: lastChunkError || "تعذر استخراج صفحات الوحدة، حاول الإعادة",
          },
        }));
      }
    } catch (err) {
      setUnitStatuses((prev) => ({
        ...prev,
        [unit.id]: {
          ...prev[unit.id],
          status: "error",
          error: err instanceof Error ? err.message : "خطأ غير متوقع",
        },
      }));
    } finally {
      if (activeAbortRef.current === unitAbort) {
        activeAbortRef.current = null;
      }
    }
  };

  const handleRunAllSelected = async (extractWithAi: boolean) => {
    if (!pdfFile || selectedUnits.length === 0) return;
    if (duplicateBookName) {
      setAnalyzeError(
        `فيه كتاب موجود بنفس الاسم «${duplicateBookName}». الكتاب الجديد هيتحفظ لوحده من غير ما يندمج معاه، بس غيّر اسمه لاسم مميز زي «${bookTitle.trim()} — اسم السلسلة» قبل الحفظ.`
      );
      return;
    }
    setRunningQueue(true);
    cancelRequestedRef.current = false;

    try {
      const parentBookId = await resolveBookContainerFolder();

      const snapshotStatuses = { ...unitStatuses };
      const initialMap: Record<string, UnitQueueStatus> = {};
      for (const u of selectedUnits) {
        const cur = snapshotStatuses[u.id];
        if (cur?.status !== "done") {
          initialMap[u.id] = {
            status: "pending",
            folderId: cur?.folderId,
            wordsSaved: cur?.wordsSaved,
            cardsSaved: cur?.cardsSaved,
            questionsSaved: cur?.questionsSaved,
            failedRanges: cur?.failedRanges,
          };
        }
      }
      setUnitStatuses((prev) => ({ ...prev, ...initialMap }));

      for (const u of selectedUnits) {
        if (cancelRequestedRef.current) break;
        const cur = snapshotStatuses[u.id];
        if (cur?.status === "done") continue;
        const onlyFailed =
          cur?.status === "partial" && cur.failedRanges?.length ? cur.failedRanges : undefined;
        await processSingleUnit(u, parentBookId, extractWithAi, onlyFailed);
      }

      if (extractWithAi && subjectType === "science" && scienceLabEnabled && !cancelRequestedRef.current) {
        void (async () => {
          try {
            await fetch("/api/science-lab/generate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ subjectFolderId: parentBookId }),
            });
          } catch (err) {
            console.error("[science-lab] generate trigger failed:", err);
          }
        })();
      }

      await onCompleted(parentBookId);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "حدث خطأ أثناء تنفيذ التقسيم");
    } finally {
      setRunningQueue(false);
    }
  };

  const handleRetryUnit = async (unit: BookUnitPlan, onlyFailed = false) => {
    if (!pdfFile) return;
    setRunningQueue(true);
    cancelRequestedRef.current = false;
    try {
      const parentBookId = await resolveBookContainerFolder();
      const failedRanges = onlyFailed ? unitStatuses[unit.id]?.failedRanges : undefined;
      await processSingleUnit(unit, parentBookId, true, failedRanges);
      await onCompleted(parentBookId);
    } finally {
      setRunningQueue(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Stage 1: Select Full Textbook PDF */}
      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-xs font-bold">
              <BookOpen className="w-3.5 h-3.5" />
              <span>تقسيم الكتب الكبيرة تلقائياً (حتى 500+ صفحة)</span>
            </div>
            <h3 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">
              ارفع الكتاب الكامل، وسيقرأ الذكاء الاصطناعي الفهرس ويقسّمه لوحدات
            </h3>
            <p className="text-xs text-[#5C6370]">
              يتم فحص الفهرس وقص الصفحات على جهازك بدون إرسال ملف الـ 50MB كاملاً في طلب واحد.
            </p>
          </div>

          <label className="tactile-btn tactile-btn-soft px-5 py-3 rounded-2xl text-sm font-bold cursor-pointer text-center shrink-0">
            <span>{pdfFile ? "تغيير الكتاب" : "اختيار كتاب PDF كامل"}</span>
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => handlePickPdf(e.target.files?.[0])}
            />
          </label>
        </div>

        {pdfFile && pdfInfo && (
          <div className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-sm text-[#1F242B]">{pdfFile.name}</div>
              <div className="text-xs font-bold text-[#146B5E] mt-0.5">
                {pdfInfo.pageCount} صفحة • {pdfInfo.sizeMB} ميجابايت
              </div>
            </div>

            <button
              type="button"
              disabled={analyzing || runningQueue}
              onClick={handleAnalyzeBook}
              className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري قراءة الفهرس وتحديد الوحدات...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>تحليل فهرس الكتاب وتقسيمه</span>
                </>
              )}
            </button>
          </div>
        )}

        {analyzeError && (
          <div className="p-3.5 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs sm:text-sm font-bold text-[#C93B3B]">
            {analyzeError}
          </div>
        )}

        {tocNotice && (
          <div className="p-3.5 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs sm:text-sm font-bold text-[#146B5E]">
            {tocNotice}
          </div>
        )}
      </div>

      {/* Stage 2: Editable Unit Blueprint */}
      {hasBlueprint && pdfInfo && (
        <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-5 border-2 border-[#2457A7]/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-[#1F242B]">
                خطة تقسيم الكتاب ({selectedUnits.length} من {units.length} وحدة محددة)
              </h3>
              <p className="text-xs text-[#5C6370]">
                راجع عناوين الوحدات وأرقام صفحات PDF (1 إلى {pdfInfo.pageCount}) قبل البدء
              </p>
            </div>

            {createdBookFolderId && (
              <Link
                href={`/folder/${createdBookFolderId}`}
                className="tactile-btn tactile-btn-teal px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <BookOpen className="w-4 h-4" />
                <span>فتح مجلد الكتاب الآن</span>
              </Link>
            )}
          </div>

          {/* Book Metadata + Destination Folder */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]">
            <div>
              <label className="block text-[11px] font-bold text-[#5C6370] mb-1">اسم مجلد الكتاب/المادة</label>
              <input
                type="text"
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                disabled={runningQueue}
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#5C6370] mb-1">نوع المادة</label>
              <select
                value={subjectType}
                onChange={(e) => {
                  const val = e.target.value as SubjectType;
                  setSubjectType(val);
                  if (!customChunkEdited) {
                    setChunkSize(val === "english" ? 4 : 8);
                  }
                }}
                disabled={runningQueue}
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              >
                <option value="english">اللغة الإنجليزية</option>
                <option value="arabic">اللغة العربية</option>
                <option value="science">العلوم</option>
                <option value="social">الدراسات الاجتماعية</option>
                <option value="math">الرياضيات</option>
                <option value="other">مادة أخرى</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#5C6370] mb-1">الصف الدراسي</label>
              <input
                type="text"
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                disabled={runningQueue}
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#5C6370] mb-1">مكان الحفظ</label>
              <select
                value={destMode === "new_subject" ? `new:${parentGradeId}` : `exist:${existingFolderId}`}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith("new:")) {
                    setDestMode("new_subject");
                    setParentGradeId(val.slice(4));
                  } else {
                    setDestMode("existing_folder");
                    setExistingFolderId(val.slice(6));
                  }
                }}
                disabled={runningQueue || Boolean(createdBookFolderId)}
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              >
                <option value="new:">مجلد مادة جديد (في الرئيسية)</option>
                {folders
                  .filter((f) => f.kind === "grade")
                  .map((g) => (
                    <option key={g.id} value={`new:${g.id}`}>
                      مجلد مادة جديد داخل: {g.name}
                    </option>
                  ))}
                {folders
                  .filter((f) => f.kind !== "unit")
                  .map((f) => (
                    <option key={f.id} value={`exist:${f.id}`}>
                      داخل المجلد الحالي: {f.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {duplicateBookName && (
            <div className="p-3.5 rounded-2xl bg-[#E6A817]/15 border border-[#E6A817]/40 text-xs sm:text-sm font-bold text-[#8B6207]" role="alert">
              فيه كتاب موجود بنفس الاسم «{duplicateBookName}». الكتاب الجديد هيتحفظ كتاب مستقل
              لوحده ومش هيندمج مع الموجود ولا هيبوّظ تقدمه، بس لازم اسم مميز عشان الطالب يميزه
              في «اختيار كتبي» — زي «{bookTitle.trim()} — الأضواء» أو «{bookTitle.trim()} — الامتحان».
            </div>
          )}

          {/* Toolbar: Global Offset, Select All, Sub-lessons, Chunk size */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runningQueue}
                onClick={() => {
                  const allSelected = units.every((u) => u.selected);
                  setUnits((prev) => prev.map((u) => ({ ...u, selected: !allSelected })));
                }}
                className="px-3 py-1.5 rounded-xl bg-[#F2EADB] border border-[#E4D9C8] text-[#1F242B] cursor-pointer"
              >
                {units.every((u) => u.selected) ? "إلغاء تحديد الكل" : "تحديد الكل"}
              </button>

              <div className="flex items-center gap-1 bg-[#F2EADB] px-2.5 py-1 rounded-xl border border-[#E4D9C8]">
                <span className="text-[#5C6370]">إزاحة كل الصفحات:</span>
                <button
                  type="button"
                  disabled={runningQueue}
                  onClick={() => applyGlobalOffset(-1)}
                  className="px-2 py-0.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] cursor-pointer"
                >
                  -1
                </button>
                <button
                  type="button"
                  disabled={runningQueue}
                  onClick={() => applyGlobalOffset(1)}
                  className="px-2 py-0.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] cursor-pointer"
                >
                  +1
                </button>
              </div>

              <button
                type="button"
                disabled={runningQueue}
                onClick={addCustomUnit}
                className="px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-[#2457A7] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة وحدة</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {anyUnitHasLessons && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[#146B5E]">
                  <input
                    type="checkbox"
                    checked={createSubLessons}
                    onChange={(e) => setCreateSubLessons(e.target.checked)}
                    disabled={runningQueue}
                    className="accent-[#146B5E]"
                  />
                  <span>إنشاء مجلدات للدروس الفرعية</span>
                </label>
              )}

              <label className="flex items-center gap-1.5 text-[#5C6370]">
                <span>أسئلة/دفعة:</span>
                <select
                  value={questionsPerChunk}
                  onChange={(e) => setQuestionsPerChunk(Number(e.target.value))}
                  disabled={runningQueue}
                  className="px-2 py-1 rounded-lg bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"
                >
                  <option value={2}>2</option>
                  <option value={4}>4</option>
                  <option value={6}>6</option>
                  <option value={8}>8</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5 text-[#5C6370]">
                <span>صفحات/دفعة:</span>
                <select
                  value={chunkSize}
                  onChange={(e) => {
                    setChunkSize(Number(e.target.value));
                    setCustomChunkEdited(true);
                  }}
                  disabled={runningQueue}
                  className="px-2 py-1 rounded-lg bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"
                >
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                  <option value={6}>6</option>
                  <option value={8}>8</option>
                  <option value={10}>10</option>
                </select>
              </label>
            </div>
          </div>

          {/* Units List */}
          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-0.5">
            {units.map((u) => {
              const st = unitStatuses[u.id];
              const pageSpan = Math.max(1, u.end_page - u.start_page + 1);
              return (
                <div
                  key={u.id}
                  className={`p-3 rounded-2xl border transition-colors space-y-2 ${
                    st?.status === "done"
                      ? "bg-[#146B5E]/8 border-[#146B5E]/40"
                      : st?.status === "error"
                        ? "bg-[#C93B3B]/8 border-[#C93B3B]/40"
                        : st?.status === "running"
                          ? "bg-[#2457A7]/8 border-[#2457A7]/40"
                          : "bg-[#FAF6EE] border-[#E4D9C8]"
                  }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-6 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={u.selected}
                        disabled={runningQueue}
                        onChange={(e) =>
                          setUnits((prev) =>
                            prev.map((item) =>
                              item.id === u.id ? { ...item, selected: e.target.checked } : item
                            )
                          )
                        }
                        className="w-4 h-4 accent-[#C44A20] shrink-0"
                      />
                      <input
                        type="text"
                        value={u.title}
                        disabled={runningQueue}
                        onChange={(e) =>
                          setUnits((prev) =>
                            prev.map((item) =>
                              item.id === u.id ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs sm:text-sm font-bold"
                      />
                    </div>

                    <div className="sm:col-span-4 flex items-center gap-1.5 text-xs font-bold">
                      <span className="text-[#5C6370]">من</span>
                      <input
                        type="number"
                        min={1}
                        max={pdfInfo.pageCount}
                        disabled={runningQueue}
                        value={u.start_page}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(pdfInfo.pageCount, Number(e.target.value)));
                          setUnits((prev) =>
                            prev.map((item) =>
                              item.id === u.id
                                ? { ...item, start_page: val, end_page: Math.max(val, item.end_page) }
                                : item
                            )
                          );
                        }}
                        className="w-16 px-2 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-center"
                      />
                      <span className="text-[#5C6370]">إلى</span>
                      <input
                        type="number"
                        min={u.start_page}
                        max={pdfInfo.pageCount}
                        disabled={runningQueue}
                        value={u.end_page}
                        onChange={(e) => {
                          const val = Math.max(
                            u.start_page,
                            Math.min(pdfInfo.pageCount, Number(e.target.value))
                          );
                          setUnits((prev) =>
                            prev.map((item) =>
                              item.id === u.id ? { ...item, end_page: val } : item
                            )
                          );
                        }}
                        className="w-16 px-2 py-1.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-center"
                      />
                      <span className="text-[11px] text-[#5C6370] whitespace-nowrap">
                        ({pageSpan} ص)
                      </span>
                    </div>

                    <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                      {st?.status === "running" && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2457A7]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {st.chunkTotal ? `${st.chunkCurrent}/${st.chunkTotal}` : "..."}
                            {st.wordsSaved ? ` (${st.wordsSaved} ك)` : ""}
                          </span>
                        </span>
                      )}
                      {st?.status === "done" && (
                        <Link
                          href={`/folder/${st.folderId}`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#146B5E] hover:underline"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>تم</span>
                        </Link>
                      )}
                      {st?.status === "partial" && (
                        <div className="flex items-center gap-1.5">
                          {st.folderId && (
                            <Link
                              href={`/folder/${st.folderId}`}
                              className="text-[11px] font-bold text-[#146B5E] hover:underline"
                            >
                              عرض المحفوظ
                            </Link>
                          )}
                          <button
                            type="button"
                            disabled={runningQueue}
                            onClick={() => handleRetryUnit(u, true)}
                            className="px-2 py-1 rounded-lg bg-[#C44A20] text-[#FFFDF9] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>استكمال الفاشل</span>
                          </button>
                        </div>
                      )}
                      {st?.status === "error" && (
                        <button
                          type="button"
                          disabled={runningQueue}
                          onClick={() => handleRetryUnit(u, false)}
                          className="px-2 py-1 rounded-lg bg-[#C93B3B] text-[#FFFDF9] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>إعادة</span>
                        </button>
                      )}
                      {!runningQueue && st?.status !== "done" && st?.status !== "partial" && (
                        <button
                          type="button"
                          onClick={() => setUnits((prev) => prev.filter((item) => item.id !== u.id))}
                          className="p-1.5 text-[#C93B3B] hover:bg-[#C93B3B]/10 rounded-lg cursor-pointer"
                          title="حذف الوحدة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Status summary line */}
                  {(st?.status === "done" || st?.status === "partial") && (
                    <div className="text-[11px] font-bold text-[#146B5E] pr-6">
                      تم الحفظ: {st.wordsSaved ? `${st.wordsSaved} كلمة • ` : ""}
                      {st.cardsSaved ? `${st.cardsSaved} بطاقة • ` : ""}
                      {st.questionsSaved || 0} سؤال
                    </div>
                  )}
                  {(st?.status === "error" || st?.status === "partial") && st.error && (
                    <div className="text-[11px] font-bold text-[#C93B3B] pr-6 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{st.error}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4D9C8]">
            {runningQueue ? (
              <button
                type="button"
                onClick={() => {
                  cancelRequestedRef.current = true;
                  activeAbortRef.current?.abort();
                }}
                className="tactile-btn tactile-btn-soft px-5 py-3 rounded-2xl text-sm font-bold text-[#C93B3B] inline-flex items-center gap-2 cursor-pointer"
              >
                <StopCircle className="w-4 h-4" />
                <span>إيقاف فوري (مع حفظ المكتمل)</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={selectedUnits.length === 0}
                  onClick={() => handleRunAllSelected(true)}
                  className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>إنشاء المجلدات واستخراج المحتوى بالذكاء الاصطناعي</span>
                </button>

                <button
                  type="button"
                  disabled={selectedUnits.length === 0}
                  onClick={() => handleRunAllSelected(false)}
                  className="tactile-btn tactile-btn-soft px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  <FolderPlus className="w-4 h-4 text-[#146B5E]" />
                  <span>إنشاء مجلدات الوحدات فقط</span>
                </button>
              </div>
            )}

            {Object.values(unitStatuses).some((s) => s.status === "done") && !runningQueue && (
              <div className="text-xs font-bold text-[#146B5E] inline-flex items-center gap-1">
                <Check className="w-4 h-4" />
                <span>
                  اكتمل{" "}
                  {Object.values(unitStatuses).filter((s) => s.status === "done").length} من{" "}
                  {selectedUnits.length} وحدة
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
