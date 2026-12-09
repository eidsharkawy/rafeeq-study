import { NextResponse } from "next/server";
import { requireFolderAccess, requireParentOwnsFolder } from "@/lib/auth";
import { deleteLessonSummary, getDb, getLessonSummary, saveLessonSummary } from "@/lib/db";
import { accessMayGenerateAi, generateThrottleError, requireMayGenerateInFolder } from "@/lib/generate-access";
import { GeminiQuotaError, generateLessonSummary } from "@/lib/gemini";
import { buildFolderSummaryContext, folderSupportsSummary, summaryKindForFolder } from "@/lib/lesson-summary";
import { minContextChars } from "@/lib/lesson-summary-core";
import { reserveAiCall } from "@/lib/quotas";
import { getSummaryAudioInfo, queueSummaryAudio, removeSummaryAudio } from "@/lib/summary-audio";
import type { Folder } from "@/lib/types";
import { scheduleVerification } from "@/lib/content-verify";
import { enqueueFactCheck } from "@/lib/fact-check";
import { recordLessonView } from "@/lib/study-plan";
import { isSummaryPending } from "@/lib/summary-queue";

export const runtime = "nodejs";
export const maxDuration = 150;

function loadFolder(id: string): Folder | null {
  return (getDb().prepare("SELECT * FROM folders WHERE id = ?").get(id) as unknown as Folder | undefined) || null;
}

function inFlight(): Set<string> {
  const g = globalThis as unknown as { __rafeeqSummaryJobs?: Set<string> };
  if (!g.__rafeeqSummaryJobs) g.__rafeeqSummaryJobs = new Set();
  return g.__rafeeqSummaryJobs;
}

function audioPayload(folderId: string) {
  try {
    const info = getSummaryAudioInfo(folderId, { schedule: true });
    return {
      state: info.state, durationSec: info.durationSec, updatedAt: info.updatedAt,
      naturalVoice: info.naturalVoice, fallbackReason: info.fallbackReason,
      regenerating: info.regenerating,
    };
  } catch {
    return { state: "none" as const, durationSec: null, updatedAt: null, naturalVoice: false, fallbackReason: null, regenerating: false };
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { access, error } = await requireFolderAccess(id, request);
  if (error) return error;
  const folder = loadFolder(id);
  if (!folder) return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  const supported = folderSupportsSummary(folder);
  const kind = supported ? summaryKindForFolder(folder) : null;
  const record = supported ? getLessonSummary(id) : null;
  const pending = supported ? isSummaryPending(id) : false;
  const hasEnoughContext = supported && kind
    ? Boolean(record) || buildFolderSummaryContext(id).chars >= minContextChars(kind)
    : false;
  const mayGenerate = supported && accessMayGenerateAi(access);
  // study plan: a signed-in child who loads a lesson's summary has "opened" it (parents browsing as the child don't count)
  if (record && access.isStudent && access.childId) recordLessonView(access.childId, id);
  return NextResponse.json({
    supported,
    kind,
    pending,
    hasEnoughContext,
    summary: record ? { content: record.content, updatedAt: record.updated_at } : null,
    audio: record ? audioPayload(id) : null,
    canGenerate: mayGenerate && (access.isParent || !record),
    canRegenerate: mayGenerate && access.isParent,
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const gate = await requireMayGenerateInFolder(id, request);
  if (gate.error || !gate.parent) return gate.error!;
  const folder = loadFolder(id);
  if (!folder) return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  if (!folderSupportsSummary(folder)) {
    return NextResponse.json({ error: "ملخص الشرح متاح للدروس فقط (مش للمادة أو الصف)" }, { status: 400 });
  }
  const existing = getLessonSummary(id);
  if (existing && !gate.access.isParent) {
    return NextResponse.json(
      { error: "الملخص موجود بالفعل. ولي الأمر هو اللي يقدر يعيد توليده." },
      { status: 403 }
    );
  }
  if (inFlight().has(id)) {
    return NextResponse.json({ error: "الملخص بيتولّد دلوقتي. استنى شوية." }, { status: 409 });
  }

  const kind = summaryKindForFolder(folder);
  const { contextText, chars } = buildFolderSummaryContext(id);
  if (contextText.length < minContextChars(kind)) {
    return NextResponse.json(
      { error: "محتوى الدرس قليل ومش كفاية لعمل ملخص. ضيف مصدر أو بطاقات الأول." },
      { status: 400 }
    );
  }

  const throttled = generateThrottleError(gate.access);
  if (throttled) return throttled;
  const quotaErr = reserveAiCall(gate.parent);
  if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });

  inFlight().add(id);
  try {
    const { content, model } = await generateLessonSummary({
      title: folder.name,
      gradeLevel: folder.grade_level,
      contextText,
      kind,
    });
    saveLessonSummary({
      folderId: id,
      content,
      model,
      sourceChars: chars,
      generatedBy: gate.access.isParent ? `parent:${gate.access.parentId}` : `student:${gate.access.childId}`,
    });
    enqueueFactCheck("lesson_summaries", [id]);
    scheduleVerification();
    const record = getLessonSummary(id);
    // the spoken version is made in the background (free Edge TTS), the panel polls for it
    try {
      queueSummaryAudio(id);
    } catch {
      /* audio is optional */
    }
    return NextResponse.json({
      summary: record ? { content: record.content, updatedAt: record.updated_at } : null,
      audio: record ? audioPayload(id) : null,
    });
  } catch (err) {
    const status = err instanceof GeminiQuotaError ? 429 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر توليد الملخص" },
      { status }
    );
  } finally {
    inFlight().delete(id);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsFolder(id);
  if (error) return error;
  deleteLessonSummary(id);
  try {
    removeSummaryAudio(id);
  } catch {
    /* audio is optional */
  }
  return NextResponse.json({ ok: true });
}
