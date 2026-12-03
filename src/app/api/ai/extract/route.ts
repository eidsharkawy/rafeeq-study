import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  enrichManualWords,
  extractEnglishContent,
  extractSubjectContent,
  type InlineFileInput,
} from "@/lib/gemini";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";
import { requireMayAddSources } from "@/lib/source-access";
import type { Folder, ParentAccount } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const folderId = String(formData.get("folderId") || "").trim();

    let parent: ParentAccount;
    if (folderId) {
      const gate = await requireMayAddSources(folderId, request);
      if (gate.error || !gate.parent) return gate.error!;
      parent = gate.parent;
    } else {
      // Extract without a folder is parent-only (legacy / ad-hoc preview).
      const session = await requireParentSession();
      if (session.error || !session.parent) return session.error!;
      parent = session.parent;
    }

    const throttleKey = folderId ? `extract:${parent.id}:${folderId}` : `extract:${parent.id}`;
    if (!allowRequest(throttleKey, 40, 60 * 60 * 1000)) {
      return NextResponse.json(
        { error: "حاولت تستخرج دروس كتير في وقت قصير. استنى شوية وحاول تاني." },
        { status: 429 }
      );
    }
    const quotaErr = reserveAiCall(parent);
    if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });
    const mode = String(formData.get("mode") || "english").trim(); // 'english' | 'subject' | 'enrich'
    const text = String(formData.get("text") || "").trim();
    const questionCount = Number(formData.get("questionCount") || 6);

    const parseOptInt = (v: FormDataEntryValue | null): number | null => {
      if (v === null) return null;
      const s = String(v).trim();
      if (!s) return null;
      const n = Math.round(Number(s));
      return Number.isFinite(n) ? n : null;
    };
    const pageStart = parseOptInt(formData.get("pageStart"));
    const pageEnd = parseOptInt(formData.get("pageEnd"));
    const pageOffset = parseOptInt(formData.get("pageOffset"));

    const db = getDb();
    const folder = folderId
      ? (db.prepare("SELECT * FROM folders WHERE id = ?").get(folderId) as unknown as
          | Folder
          | undefined)
      : undefined;

    const gradeLevel =
      String(formData.get("gradeLevel") || "").trim() || folder?.grade_level || "";

    const rawFiles = formData.getAll("files");
    const files: InlineFileInput[] = [];

    for (const item of rawFiles) {
      if (item instanceof File && item.size > 0) {
        if (item.size > 20 * 1024 * 1024) {
          return NextResponse.json(
            {
              error: `حجم الملف (${item.name}) أكبر من 20 ميجابايت. برجاء تحديد نطاق صفحات أصغر من كتاب PDF.`,
            },
            { status: 400 }
          );
        }
        const arrayBuf = await item.arrayBuffer();
        files.push({
          mimeType: item.type || "application/octet-stream",
          dataBase64: Buffer.from(arrayBuf).toString("base64"),
          name: item.name,
        });
      }
    }

    if (files.length === 0 && !text) {
      return NextResponse.json(
        { error: "برجاء رفع ملف PDF أو صور أو كتابة نص/كلمات للتحليل" },
        { status: 400 }
      );
    }

    if (mode === "enrich") {
      const result = await enrichManualWords({
        wordsInput: text,
        gradeLevel,
        generateQuizCount: questionCount,
        defaultPage: pageStart,
      });
      return NextResponse.json({
        mode: "english",
        vocab_words: result.vocab_words || [],
        study_cards: [],
        questions: result.questions || [],
        summary_text: result.summary_text || "",
      });
    }

    const effectiveSubject = folder?.subject_type || "english";

    if (mode === "english" || (mode === "auto" && effectiveSubject === "english")) {
      const result = await extractEnglishContent({
        files,
        text,
        gradeLevel,
        generateQuizCount: questionCount,
        pageStart,
        pageEnd,
        pageOffset,
      });
      return NextResponse.json({
        mode: "english",
        vocab_words: result.vocab_words || [],
        study_cards: result.study_cards || [],
        questions: result.questions || [],
        summary_text: result.summary_text || "",
      });
    }

    const result = await extractSubjectContent({
      files,
      text,
      subjectType: effectiveSubject === "english" ? "other" : effectiveSubject,
      gradeLevel,
      generateQuizCount: questionCount,
      pageStart,
      pageEnd,
      pageOffset,
    });
    return NextResponse.json({
      mode: "subject",
      vocab_words: [],
      study_cards: result.study_cards || [],
      questions: result.questions || [],
      summary_text: result.summary_text || "",
    });
  } catch (err) {
    console.error("AI extract error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "حدث خطأ أثناء التحليل بالذكاء الاصطناعي",
      },
      { status: 500 }
    );
  }
}
