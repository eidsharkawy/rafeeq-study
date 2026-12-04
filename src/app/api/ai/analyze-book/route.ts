import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { bookKey, getStoredPlan, normalizePlan, savePlan, type StoredPlan } from "@/lib/content-verify";
import { analyzeBookStructure } from "@/lib/gemini";
import { reserveAiCall } from "@/lib/quotas";
import type { BookAnalysisResult, SubjectType } from "@/lib/types";

function planToResult(plan: StoredPlan, extra: Partial<BookAnalysisResult> = {}): BookAnalysisResult {
  return {
    book_title: plan.book_title || "كتاب دراسي",
    detected_subject: (plan.subject_type || "other") as SubjectType,
    detected_grade: extra.detected_grade || plan.detected_grade || "",
    toc_found: true,
    page_offset: plan.page_offset,
    units: plan.units.map((u) => ({ title: u.title, start_page: u.start_page, end_page: u.end_page, lessons: u.lessons })),
    review_ranges: plan.review_ranges,
    issues: plan.issues,
    ...extra,
  };
}

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const totalPages = Number(formData.get("totalPages") || 0);
    const pickedPagesRaw = String(formData.get("pickedPages") || "").trim();
    const bookName = String(formData.get("bookName") || "").trim();
    const refresh = String(formData.get("refresh") || "") === "1";

    if (!Number.isFinite(totalPages) || totalPages < 1) {
      return NextResponse.json({ error: "عدد صفحات الكتاب غير صالح" }, { status: 400 });
    }

    // The TOC is detected once per book: reuse the stored, validated plan.
    if (bookName && !refresh) {
      const stored = getStoredPlan(parent.id, bookKey(bookName, totalPages));
      if (stored && stored.units.length > 0) {
        return NextResponse.json(planToResult(stored, { cached: true }));
      }
    }

    const quotaErr = reserveAiCall(parent);
    if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "ملف الفهرس مطلوب" }, { status: 400 });
    }
    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json(
        { error: "حجم شريحة الفهرس يتجاوز الحد المسموح (20 ميجابايت)" },
        { status: 400 }
      );
    }

    const pickedPages = pickedPagesRaw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1);

    const arrayBuf = await file.arrayBuffer();
    const result = await analyzeBookStructure({
      file: {
        mimeType: file.type || "application/pdf",
        dataBase64: Buffer.from(arrayBuf).toString("base64"),
        name: file.name,
      },
      totalPages,
      pickedPages: pickedPages.length > 0 ? pickedPages : [1, 2, 3, 4, 5, 6],
    });

    // Validate / auto-correct: non-overlapping units, review & exam pages cut out.
    const plan = normalizePlan(result, totalPages);
    if (bookName && plan.units.length > 0) savePlan(parent.id, bookName, totalPages, plan);

    return NextResponse.json(
      planToResult(plan, {
        detected_grade: result.detected_grade,
        toc_found: result.toc_found,
        model_used: result.model_used,
        detected_subject: result.detected_subject,
      })
    );
  } catch (err) {
    console.error("Analyze book error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "تعذر تحليل فهرس الكتاب بالذكاء الاصطناعي",
      },
      { status: 500 }
    );
  }
}
