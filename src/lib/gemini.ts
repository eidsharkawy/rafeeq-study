import { GoogleGenAI, Type, type Part } from "@google/genai";
import { PDFDocument } from "pdf-lib";
import crypto from "node:crypto";
import { getSetting, setSetting } from "./db";
import {
  getElevenLabsLongModel,
  getElevenLabsVoice,
  hasElevenLabsKeys,
  parseDialogueTurns,
  synthesizeBlocksWithElevenLabs,
  synthesizeWithElevenLabs,
} from "./elevenlabs";
import {
  hasOpenAiTtsKeys,
  synthesizeBlocksWithOpenAiTts,
  synthesizeWithOpenAiTts,
} from "./openai-tts";
import { ensureWavBuffer, transcodeMp3ToWav } from "./media-storage";
import {
  getVoiceTutVoice,
  hasVoiceTutConfig,
  synthesizeBlocksWithVoiceTut,
  synthesizeWithVoiceTut,
} from "./voicetut-tts";
import {
  buildSummaryPrompt,
  findUngroundedQuotes,
  normalizeSummary,
  SUMMARY_RESPONSE_SCHEMA,
  type LessonSummaryContent,
  type SummaryKind,
} from "./lesson-summary-core";
import type {
  BookAnalysisResult,
  ExtractedCardDraft,
  ExtractedQuestionDraft,
  ExtractedVocabDraft,
  SubjectType,
} from "./types";

export interface InlineFileInput {
  mimeType: string;
  dataBase64: string;
  name: string;
}

declare global {
  var __rafeeqKeyCursor: number | undefined;
  var __rafeeqKeyCooldowns: Map<string, number> | undefined;
  var __rafeeqModelCooldowns: Map<string, number> | undefined;
}

const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
];

export class GeminiQuotaError extends Error {
  retryAt: number;
  constructor(message: string, retryAt: number) {
    super(message);
    this.name = "GeminiQuotaError";
    this.retryAt = retryAt;
  }
}

const COOLDOWN_SETTING = "gemini_key_cooldowns";

/** Stable id per API key (so cooldowns survive restarts and key list re-ordering). */
function keyId(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}

/**
 * Cooldowns are keyed by `${keyId}:${model}` and persisted in app_settings, so a pm2 restart
 * doesn't burn fresh requests against keys we already know are exhausted.
 */
function getCooldownMap(): Map<string, number> {
  if (!globalThis.__rafeeqKeyCooldowns) {
    const map = new Map<string, number>();
    try {
      const raw = getSetting(COOLDOWN_SETTING);
      if (raw) {
        const now = Date.now();
        for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, number>)) {
          if (typeof v === "number" && v > now) map.set(k, v);
        }
      }
    } catch {
      // ignore corrupt cooldown state
    }
    globalThis.__rafeeqKeyCooldowns = map;
  }
  return globalThis.__rafeeqKeyCooldowns;
}

function setCooldown(apiKey: string, model: string, until: number) {
  const map = getCooldownMap();
  map.set(`${keyId(apiKey)}:${model}`, until);
  const now = Date.now();
  const obj: Record<string, number> = {};
  for (const [k, v] of map) {
    if (v > now) obj[k] = v;
    else map.delete(k);
  }
  try {
    setSetting(COOLDOWN_SETTING, JSON.stringify(obj));
  } catch {
    // non-fatal
  }
}

function getCooldown(apiKey: string, model: string): number {
  return getCooldownMap().get(`${keyId(apiKey)}:${model}`) ?? 0;
}

/** Free-tier daily quotas reset at midnight Pacific time (~08:00 UTC). */
function nextDailyQuotaReset(): number {
  const now = new Date();
  const reset = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8, 5, 0)
  );
  if (reset.getTime() <= now.getTime()) reset.setUTCDate(reset.getUTCDate() + 1);
  return reset.getTime();
}

function quotaMessage(keysCount: number, retryAt: number): string {
  const waitMs = retryAt - Date.now();
  let when: string;
  if (!retryAt || waitMs <= 2 * 60 * 1000) {
    when = "حاول مرة أخرى بعد دقيقة";
  } else if (waitMs <= 60 * 60 * 1000) {
    when = `حاول مرة أخرى بعد حوالي ${Math.ceil(waitMs / 60000)} دقيقة`;
  } else {
    const time = new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Asia/Riyadh",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(retryAt));
    when = `تتجدد الحصة تلقائياً حوالي الساعة ${time} بتوقيت السعودية`;
  }
  return `تم استنفاد حصة الذكاء الاصطناعي المجانية على جميع المفاتيح (${keysCount}). ${when}، أو أضف مفتاحاً جديداً من الإعدادات.`;
}

function getModelCooldownMap(): Map<string, number> {
  if (!globalThis.__rafeeqModelCooldowns) {
    globalThis.__rafeeqModelCooldowns = new Map<string, number>();
  }
  return globalThis.__rafeeqModelCooldowns;
}

export function parseApiKeys(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const items = raw
    .split(/[\r\n,;]+/)
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  return Array.from(new Set(items));
}

export function getConfiguredApiKeys(): string[] {
  const dbKeys = parseApiKeys(getSetting("gemini_api_keys"));
  const dbLegacy = parseApiKeys(getSetting("gemini_api_key"));
  const envKeys = parseApiKeys(process.env.GEMINI_API_KEYS);
  const envLegacy = parseApiKeys(process.env.GEMINI_API_KEY);
  return Array.from(new Set([...dbKeys, ...dbLegacy, ...envKeys, ...envLegacy]));
}

export function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return "";
  return k.length > 8 ? `${k.slice(0, 4)}••••${k.slice(-4)}` : "••••••••";
}

export function getMaskedApiKeys(): {
  count: number;
  maskedKeys: string[];
  maskedKey: string;
} {
  const keys = getConfiguredApiKeys();
  const maskedKeys = keys.map(maskApiKey);
  return {
    count: keys.length,
    maskedKeys,
    maskedKey: maskedKeys[0] || "",
  };
}

export function getExtractModel(): string {
  return (
    getSetting("gemini_extract_model")?.trim() ||
    process.env.GEMINI_EXTRACT_MODEL?.trim() ||
    getSetting("gemini_model")?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    "gemini-3.8-flash"
  );
}

export function getSmartModel(): string {
  return (
    getSetting("gemini_smart_model")?.trim() ||
    process.env.GEMINI_SMART_MODEL?.trim() ||
    "gemini-4-hydrogen"
  );
}

type ErrorKind = "quota_daily" | "quota_minute" | "invalid_key" | "transient" | "not_found" | "fatal";

function classifyGeminiError(err: unknown): ErrorKind {
  if (!err || typeof err !== "object") return "fatal";
  const e = err as { status?: number; message?: string; name?: string };
  const msg = String(e.message || "");
  const status = e.status;

  if (
    status === 401 ||
    status === 403 ||
    msg.includes("API_KEY_INVALID") ||
    msg.includes("API key not valid") ||
    msg.includes("PERMISSION_DENIED")
  ) {
    return "invalid_key";
  }

  if (status === 404 || msg.includes("no longer available") || msg.includes("NOT_FOUND")) {
    return "not_found";
  }

  if (status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
    if (msg.includes("limit: 0") || msg.includes("PerDay") || msg.includes("per day")) {
      return "quota_daily";
    }
    return "quota_minute";
  }

  if (
    status === 503 ||
    e.name === "TimeoutError" ||
    e.name === "AbortError" ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("timeout") ||
    msg.includes("aborted")
  ) {
    return "transient";
  }

  return "fatal";
}

async function tryModelPoolPass(
  modelOrder: string[],
  allModels: string[],
  keys: string[],
  request: { contents: unknown; config: Record<string, unknown> },
  timeoutMs: number,
  state: {
    sawQuota: boolean;
    sawInvalidKey: boolean;
    sawTransient: boolean;
    soonestRetry: number;
    lastError: unknown;
  }
): Promise<{
  text: string | undefined;
  inlineAudio: { data: string; mimeType: string } | null;
  modelUsed: string;
} | null> {
  const modelCooldowns = getModelCooldownMap();
  const startCursor = globalThis.__rafeeqKeyCursor ?? 0;

  for (const model of modelOrder) {
    const now = Date.now();
    const orderedIndices: number[] = [];
    for (let offset = 0; offset < keys.length; offset++) {
      orderedIndices.push((startCursor + offset) % keys.length);
    }

    const ready = orderedIndices.filter((idx) => getCooldown(keys[idx], model) <= now);
    if (ready.length === 0) {
      // Every key is cooling down for this model: skip it instead of wasting a request
      state.sawQuota = true;
      for (const idx of orderedIndices) {
        const until = getCooldown(keys[idx], model);
        if (until > now && (state.soonestRetry === 0 || until < state.soonestRetry)) {
          state.soonestRetry = until;
        }
      }
      continue;
    }
    const tryOrder = ready;

    for (const keyIdx of tryOrder) {
      const apiKey = keys[keyIdx];
      const ai = new GoogleGenAI({ apiKey });

      try {
        const res = await ai.models.generateContent({
          model,
          contents: request.contents as never,
          config: {
            ...request.config,
            abortSignal: AbortSignal.timeout(timeoutMs),
          } as never,
        });
        globalThis.__rafeeqKeyCursor = (keyIdx + 1) % keys.length;
        const audioPart = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        const inlineAudio = audioPart?.inlineData?.data
          ? {
              data: audioPart.inlineData.data,
              mimeType: audioPart.inlineData.mimeType || "audio/wav",
            }
          : null;
        return { text: res.text, inlineAudio, modelUsed: model };
      } catch (err) {
        state.lastError = err;
        const kind = classifyGeminiError(err);

        if (kind === "invalid_key") {
          state.sawInvalidKey = true;
          for (const m of allModels) {
            setCooldown(apiKey, m, Date.now() + 60 * 60 * 1000);
          }
          continue;
        }

        if (kind === "quota_daily" || kind === "quota_minute") {
          state.sawQuota = true;
          const until =
            kind === "quota_daily" ? nextDailyQuotaReset() : Date.now() + 65 * 1000;
          setCooldown(apiKey, model, until);
          if (state.soonestRetry === 0 || until < state.soonestRetry) state.soonestRetry = until;
          continue;
        }

        if (kind === "transient") {
          state.sawTransient = true;
          // 503/overload/timeout on this model: cool down for 45s and fail over immediately
          modelCooldowns.set(model, Date.now() + 45 * 1000);
          break;
        }

        if (kind === "not_found") {
          modelCooldowns.set(model, Date.now() + 60 * 60 * 1000);
          break;
        }

        throw err;
      }
    }
  }

  return null;
}

export async function generateContentWithRetry(
  preferredModel: string,
  request: { contents: unknown; config: Record<string, unknown> },
  timeoutMs = 25000,
  customFallbackPool?: string[]
): Promise<{
  text: string | undefined;
  inlineAudio: { data: string; mimeType: string } | null;
  modelUsed: string;
}> {
  const keys = getConfiguredApiKeys();
  if (keys.length === 0) {
    throw new Error(
      "مفتاح Gemini API غير مضبوط. برجاء إضافته من إعدادات لوحة ولي الأمر أو في ملف .env"
    );
  }

  const pool = customFallbackPool && customFallbackPool.length > 0 ? customFallbackPool : FALLBACK_MODELS;
  const models = [preferredModel, ...pool.filter((m) => m !== preferredModel)];
  const modelCooldowns = getModelCooldownMap();
  const now0 = Date.now();
  const readyModels = models.filter((m) => (modelCooldowns.get(m) ?? 0) <= now0);
  const modelOrder = readyModels.length > 0 ? readyModels : models;

  const state = {
    sawQuota: false,
    sawInvalidKey: false,
    sawTransient: false,
    soonestRetry: 0,
    lastError: undefined as unknown,
  };

  const firstHit = await tryModelPoolPass(modelOrder, models, keys, request, timeoutMs, state);
  if (firstHit) return firstHit;

  // One quick retry pass on fast fallback models if all errors were transient (503 / timeout)
  if (state.sawTransient && !state.sawQuota && !state.sawInvalidKey) {
    await new Promise((r) => setTimeout(r, 2000));
    globalThis.__rafeeqKeyCursor = ((globalThis.__rafeeqKeyCursor ?? 0) + 1) % keys.length;
    const secondHit = await tryModelPoolPass(pool, models, keys, request, timeoutMs, state);
    if (secondHit) return secondHit;
  }

  if (state.sawQuota) {
    throw new GeminiQuotaError(quotaMessage(keys.length, state.soonestRetry), state.soonestRetry);
  }
  if (state.sawInvalidKey) {
    throw new Error(
      `فشل التحقق من صلاحية مفاتيح Gemini (${keys.length}). تأكد من صحة المفاتيح في الإعدادات.`
    );
  }

  throw state.lastError instanceof Error
    ? state.lastError
    : new Error("تعذر الاتصال بخدمة الذكاء الاصطناعي حالياً، حاول بعد لحظات");
}

function buildContentParts(
  prompt: string,
  files: InlineFileInput[],
  text?: string
): Part[] {
  const parts: Part[] = [{ text: prompt }];

  if (text && text.trim()) {
    parts.push({ text: `\n\n--- النص المُدخل ---\n${text.trim()}` });
  }

  for (const file of files) {
    parts.push({
      inlineData: {
        mimeType: file.mimeType,
        data: file.dataBase64,
      },
    });
  }

  return parts;
}

function normalizeSourcePage(
  raw: unknown,
  fallback: number | null = null
): number | null {
  if (raw !== null && raw !== undefined && raw !== "") {
    const n = Math.round(Number(raw));
    if (Number.isFinite(n) && n >= 1 && n <= 2000) {
      return n;
    }
  }
  if (fallback !== null && fallback !== undefined) {
    const f = Math.round(Number(fallback));
    if (Number.isFinite(f) && f >= 1 && f <= 2000) {
      return f;
    }
  }
  return null;
}

const QUESTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    question_type: {
      type: Type.STRING,
      description: "Must be one of: mcq, true_false, fill_blank",
    },
    prompt: { type: Type.STRING },
    options: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "4 options for mcq, ['صح','خطأ'] for true_false, [] for fill_blank",
    },
    correct_answer: { type: Type.STRING },
    explanation_ar: { type: Type.STRING },
    difficulty: { type: Type.INTEGER },
    source_page: { type: Type.INTEGER },
  },
  required: ["question_type", "prompt", "options", "correct_answer", "explanation_ar", "difficulty"],
};

function normalizeSubjectType(raw: string | undefined): SubjectType {
  const s = String(raw || "").trim().toLowerCase();
  if (s.includes("english") || s.includes("انجليز") || s.includes("إنجليز")) return "english";
  if (s.includes("arabic") || s.includes("عرب")) return "arabic";
  if (s.includes("science") || s.includes("علوم")) return "science";
  if (s.includes("social") || s.includes("دراسات")) return "social";
  if (
    s.includes("math") ||
    s.includes("رياض") ||
    s.includes("حساب") ||
    s.includes("جبر") ||
    s.includes("هندس")
  ) {
    return "math";
  }
  return "other";
}

export async function analyzeBookStructure(params: {
  file: InlineFileInput;
  totalPages: number;
  pickedPages: number[];
}): Promise<BookAnalysisResult> {
  const model = getExtractModel();
  const totalPages = Math.max(1, Math.round(params.totalPages));
  const pickedStr = params.pickedPages.join(", ");

  const prompt = `You are inspecting a textbook PDF that has ${totalPages} total PDF pages.
The attached PDF contains ONLY PDF pages [${pickedStr}] (in that exact order) from the textbook.

Task:
1. Identify the book title (book_title), subject (detected_subject: MUST be one of english, arabic, science, social, math, other), and grade level in Arabic (detected_grade, e.g. "الصف الرابع الابتدائي").
2. Find the Table of Contents / الفهرس / Contents page(s) inside these pages. Set toc_found = true if a Table of Contents is visible, otherwise false.
3. Extract ALL main Units / Themes / Chapters (الوحدات أو الفصول الرئيسية) in order.
   - CRITICAL PAGE NUMBERING RULE: Printed page numbers in books often differ from 1-based PDF page numbers because of covers/intro pages. If you see both the PDF page index and printed page number, estimate page_offset = (PDF page number - printed page number), and output start_page and end_page as 1-based PDF page numbers within [1, ${totalPages}]!
   - If the unit end page is not explicitly printed, infer end_page = (next unit's start_page - 1), and for the last unit use up to ${totalPages} (or before final revision if separate).
   - If the Table of Contents explicitly lists lessons inside a unit, also include them in lessons[] (with start_page and end_page in [1, ${totalPages}]); otherwise return lessons: [].
   - Keep unit titles clean and clear (e.g. "Unit 1: The Five Senses" or "الوحدة الأولى: التكيف والبقاء").
4. List review_ranges: page ranges (1-based PDF pages) that are NOT lessons of a single unit: general/term revisions, cumulative tests, model exams, final exams, answer keys (kind = "review" | "exam" | "answers"). Units must NOT include these pages: end each unit before them.`;

  const { text, modelUsed } = await generateContentWithRetry(model, {
    contents: [{ role: "user", parts: buildContentParts(prompt, [params.file]) }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          book_title: { type: Type.STRING },
          detected_subject: { type: Type.STRING },
          detected_grade: { type: Type.STRING },
          toc_found: { type: Type.BOOLEAN },
          page_offset: { type: Type.INTEGER },
          review_ranges: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                start_page: { type: Type.INTEGER },
                end_page: { type: Type.INTEGER },
                kind: { type: Type.STRING },
              },
              required: ["start_page", "end_page", "kind"],
            },
          },
          units: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                start_page: { type: Type.INTEGER },
                end_page: { type: Type.INTEGER },
                lessons: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      start_page: { type: Type.INTEGER },
                      end_page: { type: Type.INTEGER },
                    },
                    required: ["title", "start_page", "end_page"],
                  },
                },
              },
              required: ["title", "start_page", "end_page"],
            },
          },
        },
        required: ["book_title", "detected_subject", "detected_grade", "toc_found", "page_offset", "units"],
      },
    },
  }, 40000);

  if (!text) throw new Error("لم يرجع الذكاء الاصطناعي استجابة صالحة لتحليل الفهرس");
  const parsed = JSON.parse(text) as {
    book_title?: string;
    detected_subject?: string;
    detected_grade?: string;
    toc_found?: boolean;
    page_offset?: number;
    review_ranges?: Array<{ start_page?: number; end_page?: number; kind?: string }>;
    units?: Array<{
      title?: string;
      start_page?: number;
      end_page?: number;
      lessons?: Array<{ title?: string; start_page?: number; end_page?: number }>;
    }>;
  };

  const clampPage = (n: unknown, fallback: number) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.max(1, Math.min(totalPages, Math.round(v)));
  };

  const units = (Array.isArray(parsed.units) ? parsed.units : [])
    .filter((u) => u && String(u.title || "").trim())
    .map((u) => {
      const s = clampPage(u.start_page, 1);
      const e = Math.max(s, clampPage(u.end_page, s));
      const lessons = (Array.isArray(u.lessons) ? u.lessons : [])
        .filter((l) => l && String(l.title || "").trim())
        .map((l) => {
          const ls = clampPage(l.start_page, s);
          const le = Math.max(ls, Math.min(e, clampPage(l.end_page, ls)));
          return { title: String(l.title).trim(), start_page: ls, end_page: le };
        });
      return {
        title: String(u.title).trim(),
        start_page: s,
        end_page: e,
        lessons,
      };
    });

  return {
    book_title: String(parsed.book_title || "كتاب دراسي").trim(),
    detected_subject: normalizeSubjectType(parsed.detected_subject),
    detected_grade: String(parsed.detected_grade || "").trim(),
    toc_found: Boolean(parsed.toc_found),
    page_offset: Number.isFinite(Number(parsed.page_offset)) ? Math.round(Number(parsed.page_offset)) : 0,
    units,
    review_ranges: (Array.isArray(parsed.review_ranges) ? parsed.review_ranges : [])
      .map((r) => {
        const s = clampPage(r.start_page, 1);
        return { start_page: s, end_page: Math.max(s, clampPage(r.end_page, s)), kind: String(r.kind || "review") };
      }),
    model_used: modelUsed,
  };
}

function cleanEnglishWord(raw: string): string {
  return String(raw || "")
    .replace(/\((?:adj|n|v|adv|prep|conj|pron|pl|sing|noun|verb|adjective|adverb)\.?[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeExtractedWords(
  list: ExtractedVocabDraft[] | undefined
): ExtractedVocabDraft[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: ExtractedVocabDraft[] = [];
  for (const item of list) {
    const cleaned = cleanEnglishWord(item?.word || "");
    const meaning = String(item?.meaning_ar || "").trim();
    if (!cleaned || !meaning) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...item,
      word: cleaned,
      meaning_ar: meaning,
    });
  }
  return out;
}

const IGNORED_HEADINGS = new Set([
  "listen and say",
  "look and read",
  "read and circle",
  "read and answer",
  "read and match",
  "read and complete",
  "choose the correct answer",
  "how to write",
  "how to write a non-fiction text",
  "writing tip",
  "tip",
  "check your writing",
  "non-fiction writing",
  "non-fiction writing should include",
  "an introductory sentence",
  "a closing sentence",
  "details that are all true",
  "main vocabulary",
  "key vocabulary",
  "extra vocabulary",
  "conjugation of verbs",
  "irregular verbs",
  "regular verbs",
  "expressions and phrases",
  "important expressions",
  "important expressions and prepositions",
  "study",
  "remember",
  "notes",
  "definitions",
  "adjectives",
  "present",
  "past",
]);

function isValidVocabItem(word: string, meaningAr: string): boolean {
  const w = word.trim();
  const m = meaningAr.trim();
  if (!w || !m) return false;
  // Meaning must contain Arabic letters
  if (!/[\u0600-\u06FF]/.test(m)) return false;
  // Reject questions, exclamations, labels ending with ':'
  if (/[?!]/.test(w) || w.endsWith(":")) return false;
  // Reject full sentences / writing tips (> 5 words)
  if (w.split(/\s+/).length > 5) return false;
  const normalized = w
    .toLowerCase()
    .replace(/[.!:,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (IGNORED_HEADINGS.has(normalized)) return false;
  return true;
}

async function splitPdfIntoSinglePages(
  file: InlineFileInput
): Promise<InlineFileInput[]> {
  if (file.mimeType !== "application/pdf") return [file];
  try {
    const bytes = Buffer.from(file.dataBase64, "base64");
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const count = src.getPageCount();
    if (count <= 1) return [file];
    const baseName = file.name.replace(/\.pdf$/i, "");
    const out: InlineFileInput[] = [];
    for (let i = 0; i < count; i++) {
      const sub = await PDFDocument.create();
      const [copied] = await sub.copyPages(src, [i]);
      sub.addPage(copied);
      const subBytes = await sub.save();
      out.push({
        mimeType: "application/pdf",
        dataBase64: Buffer.from(subBytes).toString("base64"),
        name: `${baseName}_p${i + 1}.pdf`,
      });
    }
    return out;
  } catch {
    return [file];
  }
}


function mockMode(): "" | "ok" | "quota" {
  const v = (process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase();
  if (v === "quota") return "quota";
  if (v === "1" || v === "true") return "ok";
  return "";
}

function mockQuota(): never {
  throw new GeminiQuotaError("mock quota", Date.now() + 5 * 60 * 60 * 1000);
}

function mockExtractEnglish(pageStart?: number | null): {
  vocab_words: ExtractedVocabDraft[];
  study_cards: ExtractedCardDraft[];
  questions: ExtractedQuestionDraft[];
  summary_text: string;
} {
  const page = typeof pageStart === "number" && pageStart >= 1 ? pageStart : 1;
  return {
    vocab_words: [
      {
        word: "apple",
        meaning_ar: "تفاحة",
        phonetic_ar: "آ-بِل",
        syllables: "ap·ple",
        part_of_speech: "noun",
        example_en: "I eat an apple.",
        example_ar: "أنا آكل تفاحة.",
        emoji: "🍎",
        difficulty: 1,
        source_page: page,
      },
    ],
    study_cards: [
      {
        front: "ما هي الفاكهة؟",
        back: "التفاحة فاكهة. Apple is a fruit.",
        hint: "تبدأ بحرف A",
        source_page: page,
      },
    ],
    questions: [
      {
        question_type: "mcq",
        prompt: "What is the meaning of apple?",
        options: ["تفاحة", "موزة", "برتقالة", "كرة"],
        correct_answer: "تفاحة",
        explanation_ar: "apple تعني تفاحة.",
        difficulty: 1,
        source_page: page,
      },
    ],
    summary_text: "ملخص تجريبي: التفاحة فاكهة، وكلمة apple معناها تفاحة.",
  };
}

function mockExtractSubject(pageStart?: number | null): {
  study_cards: ExtractedCardDraft[];
  questions: ExtractedQuestionDraft[];
  summary_text: string;
} {
  const page = typeof pageStart === "number" && pageStart >= 1 ? pageStart : 1;
  return {
    study_cards: [
      {
        front: "ما عاصمة مصر؟",
        back: "القاهرة هي عاصمة جمهورية مصر العربية.",
        hint: "أكبر مدن مصر وعلى النيل",
        source_page: page,
      },
    ],
    questions: [
      {
        question_type: "mcq",
        prompt: "عاصمة مصر هي:",
        options: ["القاهرة", "الإسكندرية", "أسوان", "الأقصر"],
        correct_answer: "القاهرة",
        explanation_ar: "القاهرة هي العاصمة.",
        difficulty: 1,
        source_page: page,
      },
    ],
    summary_text: "ملخص تجريبي: القاهرة عاصمة مصر.",
  };
}

export async function extractEnglishContent(params: {
  files: InlineFileInput[];
  text?: string;
  gradeLevel?: string;
  generateQuizCount?: number;
  pageStart?: number | null;
  pageEnd?: number | null;
  pageOffset?: number | null;
}): Promise<{
  vocab_words: ExtractedVocabDraft[];
  study_cards: ExtractedCardDraft[];
  questions: ExtractedQuestionDraft[];
  summary_text: string;
}> {
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") return mockExtractEnglish(params.pageStart);
  const extractModel = getExtractModel();
  const smartModel = getSmartModel();
  const qCount = Math.min(20, Math.max(0, params.generateQuizCount ?? 6));
  const gradeNote = params.gradeLevel ? `المرحلة الدراسية: ${params.gradeLevel}.` : "";
  const pageStart = normalizeSourcePage(params.pageStart);
  const defaultFallbackPage = pageStart !== null ? pageStart : null;

  const expandedFilesNested = await Promise.all(
    params.files.map((f) => splitPdfIntoSinglePages(f))
  );
  const expandedFiles = expandedFilesNested.flat();

  interface PageTask {
    file: InlineFileInput | null;
    text?: string;
    fallbackPage: number | null;
  }

  const pageTasks: PageTask[] =
    expandedFiles.length > 0
      ? expandedFiles.map((file, idx) => ({
          file,
          text: idx === 0 ? params.text : undefined,
          fallbackPage: pageStart !== null ? pageStart + idx : null,
        }))
      : [{ file: null, text: params.text, fallbackPage: pageStart }];

  const singlePagePrompt = `أنت خبير تعليمي في اللغة الإنجليزية للمناهج المصرية والعربية (الأضواء، Gem، المعاصر).
${gradeNote}

المطلوب من هذه الصفحة الواحدة مسارَان منفصلان بدقة 100%:

أولاً — جدول الكلمات المترجمة (vocab_words):
1. استخرج فقط وحصرياً الكلمات أو الأفعال أو التعبيرات الإنجليزية التي توجد بجانبها أو تحتها مباشرة ترجمة عربية مطبوعة فعلياً داخل قوائم/جداول المفردات (Main/Key Vocabulary, Adjectives, Extra Vocabulary, Expressions & Prepositions, Conjugation of Verbs, Definitions).
2. ممنوع تماماً وضع جمل القواعد أو إرشادات الكتابة (Tip, How to write, Non-fiction writing, An introductory sentence, Details that are all true, A closing sentence) أو فقرات القراءة أو التمارين داخل vocab_words! إذا لم يوجد جدول مفردات مترجمة اضبط has_vocab_list = false وأرجع vocab_words = [].
3. عند وجود جدول مفردات: امسح كل الأعمدة والصفوف بالكامل (العمود الأيسر ثم الأوسط ثم الأيمن والصور المترجمة)، وفي جدول Conjugation of Verbs استخرج المضارع Present والماضي Past كعنصرين مستقلين، ونظّف الحقل word من أي أقواس مثل (adj)/(n)/(v)/(prep).

ثانياً — بطاقات القواعد والأزمنة وملاحظات اللغة (study_cards):
1. إذا احتوت الصفحة على شرح قواعد (Grammar)، أزمنة (Tenses مثل Past Simple / Present Simple / Continuous)، مقارنة وتفضيل، حروف جر أو أدوات ربط، صيغ السؤال والنفي، ملاحظات اللغة (Language Focus / Language Notes)، قواعد نطق (Phonics)، أو تعليمات وإرشادات كتابة/تحدث (مثل Writing Tip / How to write):
   - اضبط has_grammar_or_tips = true وأنشئ من 1 إلى 6 بطاقات تعليمية مبسطة للطفل في study_cards:
     • front: عنوان القاعدة أو الزمن أو الملاحظة بشكل واضح (مثلاً: "زمن الماضي البسيط (Past Simple) — النفي" أو "كيف نكتب نصاً واقعياً؟").
     • back: شرح القاعدة بالعربية المبسطة + التركيب/الصيغة الإنجليزية + مثال أو مثالين بالإنجليزية مع ترجمتهما.
     • hint: الكلمات الدالة (Keywords) أو تلميح ذهبي مختصر للتذكر.
2. إذا كانت الصفحة مجرد جدول كلمات فقط أو تمارين بلا شرح قواعد/تعليمات، اضبط has_grammar_or_tips = false وأرجع study_cards = [].

ثالثاً — printed_page: رقم الصفحة المطبوع في زاوية هذه الصفحة (أو 0 إن لم يوجد).`;

  const scanSchema = {
    type: Type.OBJECT,
    properties: {
      printed_page: { type: Type.INTEGER },
      has_vocab_list: { type: Type.BOOLEAN },
      has_grammar_or_tips: { type: Type.BOOLEAN },
      sections_found: { type: Type.ARRAY, items: { type: Type.STRING } },
      summary_text: { type: Type.STRING },
      vocab_words: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            word: { type: Type.STRING },
            meaning_ar: { type: Type.STRING },
            part_of_speech: { type: Type.STRING },
          },
          required: ["word", "meaning_ar", "part_of_speech"],
        },
      },
      study_cards: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            front: { type: Type.STRING },
            back: { type: Type.STRING },
            hint: { type: Type.STRING },
          },
          required: ["front", "back", "hint"],
        },
      },
    },
    required: [
      "printed_page",
      "has_vocab_list",
      "has_grammar_or_tips",
      "sections_found",
      "summary_text",
      "vocab_words",
      "study_cards",
    ],
  };

  interface PageScanResult {
    summary_text: string;
    source_page: number | null;
    vocab_words: Array<{ word: string; meaning_ar: string; part_of_speech: string }>;
    study_cards: Array<{ front: string; back: string; hint: string }>;
  }

  const pageResults: Array<PageScanResult | undefined> = new Array(pageTasks.length);
  let nextTaskIdx = 0;
  const pageConcurrency = Math.min(3, pageTasks.length);

  const runPageScanner = async () => {
    while (nextTaskIdx < pageTasks.length) {
      const idx = nextTaskIdx++;
      const task = pageTasks[idx];
      const filesForTask = task.file ? [task.file] : [];
      const { text: scanRaw } = await generateContentWithRetry(
        extractModel,
        {
          contents: [
            { role: "user", parts: buildContentParts(singlePagePrompt, filesForTask, task.text) },
          ],
          config: {
            maxOutputTokens: 16384,
            responseMimeType: "application/json",
            responseSchema: scanSchema,
          },
        },
        40000
      );

      if (!scanRaw) continue;
      const parsed = JSON.parse(scanRaw) as {
        printed_page?: number;
        has_vocab_list?: boolean;
        has_grammar_or_tips?: boolean;
        summary_text?: string;
        vocab_words?: Array<{
          word?: string;
          meaning_ar?: string;
          part_of_speech?: string;
        }>;
        study_cards?: Array<{
          front?: string;
          back?: string;
          hint?: string;
        }>;
      };

      const resolvedPage = normalizeSourcePage(parsed.printed_page, task.fallbackPage);
      const rawWords =
        parsed.has_vocab_list === false || !Array.isArray(parsed.vocab_words)
          ? []
          : parsed.vocab_words;
      const rawCards =
        parsed.has_grammar_or_tips === false || !Array.isArray(parsed.study_cards)
          ? []
          : parsed.study_cards;

      pageResults[idx] = {
        summary_text: String(parsed.summary_text || "").trim(),
        source_page: resolvedPage,
        vocab_words: rawWords.map((w) => ({
          word: String(w?.word || ""),
          meaning_ar: String(w?.meaning_ar || ""),
          part_of_speech: String(w?.part_of_speech || "word"),
        })),
        study_cards: rawCards.map((c) => ({
          front: String(c?.front || "").trim(),
          back: String(c?.back || "").trim(),
          hint: String(c?.hint || "").trim(),
        })),
      };
    }
  };

  await Promise.all(Array.from({ length: pageConcurrency }, () => runPageScanner()));

  // Deduplicate & strictly validate Pass 1 words and grammar cards across pages
  const seen = new Set<string>();
  const seenCards = new Set<string>();
  const baseWords: Array<{
    word: string;
    meaning_ar: string;
    part_of_speech: string;
    source_page: number | null;
  }> = [];
  const baseCards: ExtractedCardDraft[] = [];
  const summaryParts: string[] = [];

  for (const res of pageResults) {
    if (!res) continue;
    if (res.summary_text) {
      summaryParts.push(res.source_page ? `(ص ${res.source_page}): ${res.summary_text}` : res.summary_text);
    }
    for (const item of res.vocab_words) {
      const cleaned = cleanEnglishWord(item.word);
      const meaning = item.meaning_ar.trim();
      if (!isValidVocabItem(cleaned, meaning)) continue;
      const key = `${res.source_page ?? 0}:${cleaned.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      baseWords.push({
        word: cleaned,
        meaning_ar: meaning,
        part_of_speech: item.part_of_speech.trim() || "word",
        source_page: res.source_page,
      });
    }
    for (const card of res.study_cards) {
      if (!card.front || !card.back) continue;
      const cKey = `${res.source_page ?? 0}:${card.front.toLowerCase()}`;
      if (seenCards.has(cKey)) continue;
      seenCards.add(cKey);
      baseCards.push({
        front: card.front,
        back: card.back,
        hint: card.hint,
        source_page: res.source_page,
      });
    }
  }

  // Pass 2: Fast text-only batch enricher (phonetics, syllables, short examples, emoji) + quiz generator
  const enrichedMap = new Map<
    string,
    {
      phonetic_ar: string;
      syllables: string;
      example_en: string;
      example_ar: string;
      emoji: string;
      difficulty: number;
    }
  >();
  let generatedQuestions: ExtractedQuestionDraft[] = [];

  const hasCards = baseCards.length > 0;
  const vocabQCount =
    qCount > 0 ? (hasCards ? (baseWords.length > 0 ? Math.ceil(qCount / 2) : 0) : qCount) : 0;
  const grammarQCount =
    qCount > 0 && hasCards ? (baseWords.length === 0 ? qCount : Math.max(2, Math.floor(qCount / 2))) : 0;

  const batchSize = 50;
  const batches: Array<{ startIdx: number; items: typeof baseWords }> = [];
  for (let i = 0; i < baseWords.length; i += batchSize) {
    batches.push({ startIdx: i, items: baseWords.slice(i, i + batchSize) });
  }

  await Promise.all(
    batches.map(async ({ startIdx, items: batch }) => {
      const includeQuiz = startIdx === 0 && vocabQCount > 0;
      const listText = batch
        .map((b) => `${b.word} | ${b.meaning_ar}${b.source_page ? ` | ص ${b.source_page}` : ""}`)
        .join("\n");

      const enrichPrompt = `أنت معلم لغة إنجليزية للأطفال. أكمل لكل كلمة إنجليزية في القائمة التالية:
- word: نفس الكلمة كما هي تماماً.
- phonetic_ar: نطق تقريبي بحروف عربية مشكّلة (مثل: "إي-لِ-فانت").
- syllables: تقسيم المقاطع بالرمز · (مثل: "el·e·phant").
- example_en: جملة مثال قصيرة جداً (3-6 كلمات) تناسب الطفل.
- example_ar: ترجمة المثال بالعربية.
- emoji: إيموجي واحد معبّر.
- difficulty: رقم من 1 إلى 3.
${includeQuiz ? `كما ولّد ${vocabQCount} أسئلة تدريبية متنوعة (mcq / true_false / fill_blank) لتثبيت هذه الكلمات مع explanation_ar، وضع رقم صفحة الكلمة في الحقل source_page إن وُجد (مثل ص 25).` : "أرجع questions كمصفوفة فارغة []."}
${gradeNote}

القائمة:
${listText}`;

      try {
        const { text: enRaw } = await generateContentWithRetry(smartModel, {
          contents: [{ role: "user", parts: [{ text: enrichPrompt }] }],
          config: {
            maxOutputTokens: 16384,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                enriched: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      word: { type: Type.STRING },
                      phonetic_ar: { type: Type.STRING },
                      syllables: { type: Type.STRING },
                      example_en: { type: Type.STRING },
                      example_ar: { type: Type.STRING },
                      emoji: { type: Type.STRING },
                      difficulty: { type: Type.INTEGER },
                    },
                    required: [
                      "word",
                      "phonetic_ar",
                      "syllables",
                      "example_en",
                      "example_ar",
                      "emoji",
                      "difficulty",
                    ],
                  },
                },
                questions: {
                  type: Type.ARRAY,
                  items: QUESTION_SCHEMA,
                },
              },
              required: ["enriched", "questions"],
            },
          },
        });

        if (enRaw) {
          const parsedEn = JSON.parse(enRaw) as {
            enriched?: Array<{
              word?: string;
              phonetic_ar?: string;
              syllables?: string;
              example_en?: string;
              example_ar?: string;
              emoji?: string;
              difficulty?: number;
            }>;
            questions?: ExtractedQuestionDraft[];
          };

          for (const eItem of parsedEn.enriched || []) {
            const k = cleanEnglishWord(eItem?.word || "").toLowerCase();
            if (!k) continue;
            enrichedMap.set(k, {
              phonetic_ar: String(eItem.phonetic_ar || "").trim(),
              syllables: String(eItem.syllables || "").trim(),
              example_en: String(eItem.example_en || "").trim(),
              example_ar: String(eItem.example_ar || "").trim(),
              emoji: String(eItem.emoji || "📝").trim(),
              difficulty: Math.min(3, Math.max(1, Number(eItem.difficulty || 1))),
            });
          }

          if (includeQuiz && Array.isArray(parsedEn.questions)) {
            generatedQuestions = parsedEn.questions.map((q) => ({
              ...q,
              source_page: normalizeSourcePage(q.source_page, defaultFallbackPage),
            }));
          }
        }
      } catch {
        // Non-fatal: Pass 1 words are still preserved completely even if Pass 2 fails
      }
    })
  );

  const finalWords: ExtractedVocabDraft[] = baseWords.map((b) => {
    const en = enrichedMap.get(b.word.toLowerCase());
    return {
      word: b.word,
      meaning_ar: b.meaning_ar,
      part_of_speech: b.part_of_speech,
      phonetic_ar: en?.phonetic_ar || "",
      syllables: en?.syllables || "",
      example_en: en?.example_en || "",
      example_ar: en?.example_ar || "",
      emoji: en?.emoji || "📝",
      difficulty: en?.difficulty || 1,
      source_page: b.source_page,
    };
  });

  if (grammarQCount > 0 && baseCards.length > 0) {
    try {
      const cardsContext = baseCards
        .map((c) => `${c.source_page ? `[ص ${c.source_page}] ` : ""}- ${c.front}: ${c.back}`)
        .join("\n");
      const grammarQuiz = await generateMoreQuestions({
        subjectType: "english",
        gradeLevel: params.gradeLevel,
        contextText: cardsContext,
        existingPrompts: generatedQuestions.map((q) => q.prompt),
        count: grammarQCount,
        defaultPage: baseCards.find((c) => c.source_page)?.source_page ?? defaultFallbackPage,
      });
      if (Array.isArray(grammarQuiz.questions) && grammarQuiz.questions.length > 0) {
        generatedQuestions = [...generatedQuestions, ...grammarQuiz.questions];
      }
    } catch {
      // Non-fatal: keep extracted vocabulary and grammar cards even if grammar quiz fails
    }
  }

  return {
    vocab_words: finalWords,
    study_cards: baseCards,
    questions: generatedQuestions,
    summary_text: summaryParts.join("\n"),
  };
}

export async function enrichManualWords(params: {
  wordsInput: string;
  gradeLevel?: string;
  generateQuizCount?: number;
  defaultPage?: number | null;
}): Promise<{
  vocab_words: ExtractedVocabDraft[];
  questions: ExtractedQuestionDraft[];
  summary_text: string;
}> {
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") {
    const full = mockExtractEnglish(params.defaultPage);
    return { vocab_words: full.vocab_words, questions: full.questions, summary_text: full.summary_text };
  }
  const model = getSmartModel();
  const defaultPage = normalizeSourcePage(params.defaultPage);
  const qCount = Math.min(15, Math.max(0, params.generateQuizCount ?? 5));
  const gradeNote = params.gradeLevel ? `المرحلة الدراسية: ${params.gradeLevel}.` : "";

  const prompt = `أنت معلم لغة إنجليزية للأطفال. قام ولي الأمر بإدخال قائمة كلمات إنجليزية (قد يكون معها معنى عربي أو بدون معنى).
${gradeNote}
المطلوب: إكمال كل كلمة في القائمة بالتفاصيل التعليمية الكاملة:
- word: الكلمة الإنجليزية مصححة إملائياً بدون أي أقواس مثل (adj) أو (n).
- meaning_ar: المعنى العربي الواضح (إذا أدخله ولي الأمر فحافظ عليه وحسّنه إذا لزم).
- phonetic_ar: نطق تقريبي بحروف عربية مشكّلة (مثل: "آ-بِل").
- syllables: تقسيم المقاطع بالرمز · (مثل: "ap·ple").
- part_of_speech: noun / verb / adjective / adverb / phrase.
- example_en & example_ar: جملة بسيطة جداً للطفل مع ترجمتها.
- emoji: إيموجي مناسب.
- difficulty: من 1 إلى 3.
كما ولّد ${qCount} أسئلة تدريبية تثبت حفظ هذه الكلمات، وملخصاً قصيراً (summary_text).`;

  const { text: raw } = await generateContentWithRetry(model, {
    contents: [{ role: "user", parts: [{ text: `${prompt}\n\nقائمة الكلمات:\n${params.wordsInput}` }] }],
    config: {
      maxOutputTokens: 16384,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary_text: { type: Type.STRING },
          vocab_words: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                word: { type: Type.STRING },
                meaning_ar: { type: Type.STRING },
                phonetic_ar: { type: Type.STRING },
                syllables: { type: Type.STRING },
                part_of_speech: { type: Type.STRING },
                example_en: { type: Type.STRING },
                example_ar: { type: Type.STRING },
                emoji: { type: Type.STRING },
                difficulty: { type: Type.INTEGER },
              },
              required: [
                "word",
                "meaning_ar",
                "phonetic_ar",
                "syllables",
                "part_of_speech",
                "example_en",
                "example_ar",
                "emoji",
                "difficulty",
              ],
            },
          },
          questions: {
            type: Type.ARRAY,
            items: QUESTION_SCHEMA,
          },
        },
        required: ["summary_text", "vocab_words", "questions"],
      },
    },
  });

  if (!raw) throw new Error("لم يرجع الذكاء الاصطناعي استجابة صالحة");
  const parsed = JSON.parse(raw) as {
    vocab_words?: ExtractedVocabDraft[];
    questions?: ExtractedQuestionDraft[];
    summary_text?: string;
  };
  return {
    vocab_words: sanitizeExtractedWords(parsed.vocab_words).map((w) => ({
      ...w,
      source_page: normalizeSourcePage(w.source_page, defaultPage),
    })),
    questions: (parsed.questions || []).map((q) => ({
      ...q,
      source_page: normalizeSourcePage(q.source_page, defaultPage),
    })),
    summary_text: parsed.summary_text || "",
  };
}

const SUBJECT_LABELS: Record<SubjectType, string> = {
  english: "اللغة الإنجليزية",
  arabic: "اللغة العربية",
  science: "العلوم",
  social: "الدراسات الاجتماعية",
  math: "الرياضيات",
  other: "مادة دراسية",
};

const SUBJECT_EXTRACT_GUIDES: Record<SubjectType, string> = {
  english: "ركّز على أهم المفاهيم والقواعد والتعبيرات الواردة في الصفحات.",
  arabic:
    "ركّز في البطاقات على: معاني المفردات (الكلمة ومعناها)، المضاد والجمع والمفرد، القواعد النحوية والإملائية مع أمثلة وإعراب مبسط، الأفكار الرئيسية في الدرس، ومظاهر الجمال (التعبيرات المجازية والتشبيهات) إن وجدت.",
  science:
    "ركّز في البطاقات على: المصطلحات والتعريفات العلمية، أسئلة (علّل / بم تفسر) و(ماذا يحدث إذا)، المقارنات المهمة بين المفاهيم أو الكائنات أو الأجهزة، وخطوات واستنتاجات التجارب والأنشطة العلمية.",
  social:
    "ركّز في البطاقات على: المفاهيم والمصطلحات الجغرافية والتاريخية، التواريخ والأحداث البارزة، الشخصيات التاريخية وأهم أعمالها، أسئلة (بم تفسر) و(ما النتائج المترتبة على)، والمواقع والمعالم والموارد المذكورة.",
  math:
    "ركّز في البطاقات على: القوانين والخواص والقواعد الرياضية، وحدات القياس والتحويلات، والأمثلة والمسائل المحلولة المهمة — ضع المسألة أو اسم القانون في (front)، والحل النهائي مع خطوات الحل المبسطة بالترتيب في (back)، واكتب القانون أو أول خطوة للحل في (hint).",
  other: "ركّز في البطاقات على أهم المفاهيم والتعريفات والحقائق والقوانين الأساسية في الصفحات.",
};

const SUBJECT_QUIZ_GUIDES: Record<SubjectType, string> = {
  english:
    "نوّع الأسئلة بين الفهم وتطبيق القواعد والأزمنة (اختيار الزمن/الفعل الصحيح، تصحيح الخطأ بصح/خطأ، أو أكمل الجملة بالكلمة/الأداة المناسبة)، مع شرح القاعدة بالعربية المبسطة في explanation_ar.",
  arabic:
    "نوّع الأسئلة بين معاني المفردات والمضاد والجمع، فهم المقروء، وتطبيق القواعد النحوية والإملائية مع توضيح سبب الإجابة والقاعدة النحوية في explanation_ar.",
  science:
    "نوّع الأسئلة بين المصطلح العلمي (fill_blank)، وعلّل/السبب والنتيجة (mcq)، وصح أم خطأ مع تصويب الفكرة العلمية في explanation_ar.",
  social:
    "نوّع الأسئلة بين (من هو / ما المقصود / بم تفسر / ما النتائج) وصح أم خطأ على التواريخ والمواقع والشخصيات، مع توضيح السبب والنتيجة في explanation_ar.",
  math:
    "أنشئ مسائل حسابية وتطبيقية واضحة ومسائل كلامية قصيرة وتحويل وحدات وأسئلة على القوانين والخواص. تأكد بدقة من صحة الناتج الحسابي 100%، واشرح خطوات الحل خطوة بخطوة في explanation_ar، واجعل إجابة fill_blank رقماً أو قيمة قصيرة واضحة فقط.",
  other: "نوّع الأسئلة لقياس الفهم والتطبيق مع شرح مبسط للسبب في explanation_ar.",
};

export async function extractSubjectContent(params: {
  files: InlineFileInput[];
  text?: string;
  subjectType: SubjectType;
  gradeLevel?: string;
  generateQuizCount?: number;
  pageStart?: number | null;
  pageEnd?: number | null;
  pageOffset?: number | null;
}): Promise<{
  study_cards: ExtractedCardDraft[];
  questions: ExtractedQuestionDraft[];
  summary_text: string;
}> {
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") return mockExtractSubject(params.pageStart);
  const extractModel = getExtractModel();
  const subjectName = SUBJECT_LABELS[params.subjectType] || "مادة دراسية";
  const subjectGuide = SUBJECT_EXTRACT_GUIDES[params.subjectType] || SUBJECT_EXTRACT_GUIDES.other;
  const qCount = Math.min(25, Math.max(0, params.generateQuizCount ?? 10));
  const gradeNote = params.gradeLevel ? `المرحلة الدراسية: ${params.gradeLevel}.` : "";
  const pageStart = normalizeSourcePage(params.pageStart);
  const pageEnd = normalizeSourcePage(params.pageEnd, pageStart);
  const pageInstruction =
    pageStart !== null
      ? `\n   - source_page: الصفحات المرفقة تغطي من ص ${pageStart} إلى ص ${pageEnd ?? pageStart}؛ سجّل رقم الصفحة المطبوع على الصفحة أو الرقم التسلسلي داخل النطاق.`
      : "";

  const prompt = `أنت معلم خبير لمادة (${subjectName}) للمناهج العربية والمصرية.
${gradeNote}
تخصص المادة: ${subjectGuide}
اقرأ صفحات الكتاب أو الصور أو النص المرفق بدقة واستخرج منه:
1. بطاقات مذاكرة مركّزة (study_cards) من 5 إلى 14 بطاقة تغطي أهم نقاط هذه الصفحات:
   - front: سؤال قصير أو مصطلح أو عنوان المفهوم أو المسألة.
   - back: الإجابة الواضحة والمبسطة للطفل (أو خطوات الحل والناتج).
   - hint: تلميح ذكي يساعد الطفل على التذكر.${pageInstruction}
2. summary_text: ملخص شامل ومنظم لأهم أفكار وحقائق أو قوانين الدرس في 6 إلى 12 جملة لتوليد اختبارات دقيقة منه.`;

  const cardRequired = pageStart !== null ? ["front", "back", "hint", "source_page"] : ["front", "back", "hint"];

  const { text: raw } = await generateContentWithRetry(extractModel, {
    contents: [{ role: "user", parts: buildContentParts(prompt, params.files, params.text) }],
    config: {
      maxOutputTokens: 16384,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary_text: { type: Type.STRING },
          study_cards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING },
                hint: { type: Type.STRING },
                source_page: { type: Type.INTEGER },
              },
              required: cardRequired,
            },
          },
        },
        required: ["summary_text", "study_cards"],
      },
    },
  }, 40000);

  if (!raw) throw new Error("لم يرجع الذكاء الاصطناعي استجابة صالحة");
  const parsed = JSON.parse(raw) as {
    summary_text?: string;
    study_cards?: ExtractedCardDraft[];
  };
  const studyCards: ExtractedCardDraft[] = (
    Array.isArray(parsed.study_cards) ? parsed.study_cards : []
  ).map((c) => ({
    ...c,
    source_page: normalizeSourcePage(c.source_page, pageStart),
  }));
  const summaryText = String(parsed.summary_text || "").trim();

  let questions: ExtractedQuestionDraft[] = [];
  if (qCount > 0) {
    try {
      const cardsContext = studyCards
        .map((c) => `${c.source_page ? `[ص ${c.source_page}] ` : ""}- ${c.front}: ${c.back}`)
        .join("\n");
      const fullContext = [summaryText, cardsContext].filter(Boolean).join("\n\n");
      if (fullContext.trim()) {
        const res = await generateMoreQuestions({
          subjectType: params.subjectType,
          gradeLevel: params.gradeLevel,
          contextText: fullContext,
          existingPrompts: [],
          count: qCount,
          defaultPage: pageStart,
        });
        questions = res.questions || [];
      }
    } catch {
      // Preserve extracted study_cards + summary_text even if quiz pass fails
    }
  }

  return {
    study_cards: studyCards,
    questions,
    summary_text: summaryText,
  };
}

export async function generateMoreQuestions(params: {
  subjectType: SubjectType;
  gradeLevel?: string;
  contextText: string;
  existingPrompts: string[];
  count: number;
  defaultPage?: number | null;
}): Promise<{ questions: ExtractedQuestionDraft[] }> {
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") {
    const page = params.defaultPage ?? 1;
    return {
      questions: [
        {
          question_type: "mcq" as const,
          prompt: "سؤال توليدي تجريبي: عاصمة مصر هي؟",
          options: ["القاهرة", "الإسكندرية", "أسوان", "الأقصر"],
          correct_answer: "القاهرة",
          explanation_ar: "القاهرة هي العاصمة.",
          difficulty: 1,
          source_page: page,
        },
        {
          question_type: "true_false" as const,
          prompt: "التفاح فاكهة.",
          options: ["صح", "خطأ"],
          correct_answer: "صح",
          explanation_ar: "التفاح من الفواكه.",
          difficulty: 1,
          source_page: page,
        },
      ].slice(0, params.count || 8),
    };
  }
  const model = getSmartModel();
  const subjectName = SUBJECT_LABELS[params.subjectType] || "مادة دراسية";
  const quizGuide = SUBJECT_QUIZ_GUIDES[params.subjectType] || SUBJECT_QUIZ_GUIDES.other;
  const count = Math.min(20, Math.max(3, params.count || 8));
  const defaultPage = normalizeSourcePage(params.defaultPage);

  const prompt = `أنت معلم خبير لمادة (${subjectName}) ${params.gradeLevel ? `(${params.gradeLevel})` : ""}.
توجيهات المادة: ${quizGuide}
بناءً على محتوى الدرس التالي، أنشئ ${count} أسئلة جديدة ومختلفة تماماً لتدريب الطفل وتثبيت معلوماته.
لا تكرر أياً من الأسئلة الموجودة سابقاً.
نوّع بين mcq و true_false و fill_blank.
بالنسبة لأسئلة true_false اجعل options = ["صح", "خطأ"] و correct_answer = "صح" أو "خطأ".
بالنسبة لأسئلة mcq اجعل options مكونة من 4 خيارات و correct_answer مطابقة حرفياً لأحدها.
بالنسبة لأسئلة fill_blank اجعل options = [] و correct_answer كلمة أو كلمتين واضحتين.
إذا كانت النقاط أو الكلمات تحتوي على علامة رقم صفحة مثل [ص 25] فضع رقم الصفحة في الحقل source_page للسؤال.

الأسئلة الموجودة مسبقاً (تجنب تكرارها):
${params.existingPrompts.slice(0, 30).join("\n- ")}

محتوى الدرس:
${params.contextText}`;

  const { text: raw } = await generateContentWithRetry(model, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: QUESTION_SCHEMA,
          },
        },
        required: ["questions"],
      },
    },
  });

  if (!raw) throw new Error("لم يرجع الذكاء الاصطناعي استجابة صالحة");
  const parsed = JSON.parse(raw) as { questions?: ExtractedQuestionDraft[] };
  return {
    questions: (parsed.questions || []).map((q) => ({
      ...q,
      source_page: normalizeSourcePage(q.source_page, defaultPage),
    })),
  };
}

/** One Gemini call: an explanatory summary (idea, key words, rules, examples, mistakes, self-check) for one lesson. */
export async function generateLessonSummary(params: {
  title: string;
  gradeLevel: string;
  contextText: string;
  kind?: SummaryKind;
}): Promise<{ content: LessonSummaryContent; model: string }> {
  const kind: SummaryKind = params.kind || "math";
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") {
    const content: LessonSummaryContent =
      kind === "math"
        ? {
            idea: `هذا شرح تجريبي لدرس ${params.title}.\n\nالفكرة ببساطة: \`2 + 3 = 5\`.`,
            rules: [
              { name: "قاعدة تجريبية", statement: "ناتج \`a × b\` يساوي ناتج \`b × a\`." },
              { name: "قاعدة ثانية", statement: "\`x² = x × x\`" },
              { name: "قاعدة ثالثة", statement: "\`√9 = 3\`" },
            ],
            examples: [
              { problem: "احسب \`2 + 3\`", steps: ["نجمع العددين: \`2 + 3 = 5\`"], answer: "\`5\`" },
              { problem: "احسب \`4 × 5\`", steps: ["نضرب: \`4 × 5 = 20\`"], answer: "\`20\`" },
            ],
            mistakes: [{ mistake: "جمع الجذور المختلفة", correction: "لا يجوز: \`√2 + √3 ≠ √5\`" }],
            check: [
              { question: "احسب \`3 × 3\`", answer: "\`9\`" },
              { question: "احسب \`√16\`", answer: "\`4\`" },
              { question: "احسب \`5 + 5\`", answer: "\`10\`" },
            ],
          }
        : {
            kind,
            idea: `هذا شرح تجريبي لدرس ${params.title}.\n\nتخيل إنك بتتعلم حاجة جديدة النهاردة.`,
            vocab: [
              { word: "\`apple\`", meaning: "تفاحة", example: "I eat an apple." },
              { word: "كلمة", meaning: "معنى تجريبي", example: "" },
            ],
            rules: [
              { name: "فكرة أولى", statement: "جملة قصيرة تشرح الفكرة الأولى." },
              { name: "فكرة ثانية", statement: "جملة قصيرة تشرح الفكرة الثانية." },
            ],
            examples: [{ problem: "مثال من حياتك", steps: ["نشرح المثال في سطر."], answer: "نتعلم أن الأمثلة بتسهل الفهم." }],
            mistakes: [{ mistake: "خطأ شائع تجريبي", correction: "الصواب التجريبي." }],
            check: [
              { question: "سؤال تجريبي أول؟", answer: "إجابة أولى." },
              { question: "سؤال تجريبي ثاني؟", answer: "إجابة ثانية." },
              { question: "سؤال تجريبي ثالث؟", answer: "إجابة ثالثة." },
            ],
          };
    return { model: "mock", content };
  }
  const model = getSmartModel();
  const runOnce = async (extraNote: string) => {
    const { text: raw, modelUsed } = await generateContentWithRetry(
      model,
      {
        contents: [{ role: "user", parts: [{ text: buildSummaryPrompt(params) + extraNote }] }],
        config: {
          temperature: 0.3,
          responseMimeType: "application/json",
          responseSchema: SUMMARY_RESPONSE_SCHEMA,
        },
      },
      120000
    );
    if (!raw) throw new Error("لم يرجع الذكاء الاصطناعي استجابة صالحة");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("رد الذكاء الاصطناعي لم يكن بصيغة صحيحة. حاول مرة أخرى.");
    }
    const content = normalizeSummary(parsed, kind);
    if (!content) throw new Error("الملخص اللي رجع ناقص. حاول مرة أخرى.");
    return { content, model: modelUsed };
  };
  let result = await runOnce("");
  if (kind === "religion") {
    const bad = findUngroundedQuotes(result.content, params.contextText);
    if (bad.length > 0) {
      result = await runOnce(
        `\n\nتنبيه مهم: الاقتباسات التالية في إجابتك السابقة غير موجودة في محتوى الدرس، فلا تذكرها ولا تذكر أي آية أو حديث غير مكتوب في المحتوى حرفياً:\n${bad.map((q) => `- ${q}`).join("\n")}`
      );
      if (findUngroundedQuotes(result.content, params.contextText).length > 0) {
        throw new Error("الملخص فيه اقتباس ديني غير موجود في الدرس، فلم يُحفظ. حاول مرة أخرى.");
      }
    }
  }
  return result;
}

const TTS_MODELS = [
  "gemini-2.5-flash-preview-tts",
  "gemini-2.5-pro-preview-tts",
];

/**
 * Gemini 2.5 Flash/Pro TTS with natural Egyptian Cairene style direction.
 * Returns a WAV buffer or null if no Gemini TTS audio could be generated.
 */
export async function synthesizeEgyptianSpeechWithGemini(
  text: string,
  opts?: { voiceName?: string; timeoutMs?: number }
): Promise<Buffer | null> {
  const clean = text.trim();
  if (!clean) return null;
  const voiceName = opts?.voiceName || "Sulafat";
  const result = await generateContentWithRetry(
    TTS_MODELS[0],
    {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `تحدث بلهجة مصرية قاهرية دافئة وطبيعية جداً كمعلم محبب يشرح لطفل بحماس وابتسامة ووقفات طبيعية، وانطق أي كلمات إنجليزية بنطق إنجليزي سليم وواضح. اقرأ النص التالي فقط دون أي إضافات:\n\n${clean}`,
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        },
      },
    },
    opts?.timeoutMs ?? 60_000,
    TTS_MODELS
  );
  if (!result.inlineAudio?.data) return null;
  return ensureWavBuffer(
    Buffer.from(result.inlineAudio.data, "base64"),
    result.inlineAudio.mimeType
  );
}

export async function generateLessonAudioOverview(params: {
  title: string;
  subjectType: SubjectType;
  gradeLevel?: string;
  contextText: string;
  style?: "podcast" | "teacher";
}): Promise<{
  scriptText: string;
  audioBuffer: Buffer;
  mimeType: string;
  ext: string;
}> {
  const smartModel = getSmartModel();
  const subjectName = SUBJECT_LABELS[params.subjectType] || "مادة دراسية";
  const style: "podcast" | "teacher" = params.style === "teacher" ? "teacher" : "podcast";
  const englishHint =
    params.subjectType === "english"
      ? "عند وجود كلمات إنجليزية، اذكرها بالإنجليزية ثم اشرح معناها ونطقها ببساطة بالمصري."
      : "عند وجود مصطلحات إنجليزية اذكرها بنطقها الصحيح واشرحها ببساطة بالمصري.";

  const scriptPrompt =
    style === "podcast"
      ? `أنت معد برامج تعليمية شيقة وطبيعية للأطفال على طريقة NotebookLM Audio Overview.
اكتب نص حوار صوتي قصير وممتع باللهجة المصرية القاهرية الدافئة والمبسطة للأطفال (190 إلى 270 كلمة تقريباً، نحو دقيقة ونصف إلى دقيقتين) يشرح درس "${params.title}" في مادة (${subjectName}) ${params.gradeLevel ? `لـ ${params.gradeLevel}` : ""}.
الشخصيتان:
الأستاذ: معلم مصري دافئ ومرح يبسّط الفكرة بأمثلة من حياتنا اليومية ونبرة حماسية محببة.
سلمى: طالبة ذكية ومبتهجة تسأل أسئلة طبيعية زي ما الطفل بيفكر وتلخص الفكرة بأسلوب عفوي.

قواعد التنسيق الصوتية الصارمة:
- اكتب باللهجة المصرية الطبيعية الدافئة المهذبة المناسبة للأطفال (مثال: "أهلاً يا بطل"، "النهارده هنتعلم"، "تخيل معايا") وليست فصحى جامدة.
- اكتب كل سطر بصيغة "الأستاذ: ..." أو "سلمى: ..." فقط.
- استخدم علامات الترقيم (، . ؟ !) عشان تعطي وقفات تنفس طبيعية في الصوت.
- بدون أي رموز ماركداون (* أو # أو - أو تنسيق قوائم) وبدون أقواس وصفية أو مؤثرات مكتوبة.
- اعتمد فقط على المعلومات الموجودة في محتوى الدرس التالي.
${englishHint}

محتوى الدرس:
${params.contextText.slice(0, 8000)}`
      : `أنت معلم مصري محبب ومرح للأطفال تشرح درس "${params.title}" في مادة (${subjectName}) ${params.gradeLevel ? `لـ ${params.gradeLevel}` : ""}.
اكتب نص شرح صوتي مباشر دافئ باللهجة المصرية القاهرية الواضحة والمبسطة (180 إلى 250 كلمة) كأنك تحكي قصة أو تشرح لصديقك الصغير بحماس وود قبل المذاكرة.

قواعد التنسيق الصوتية الصارمة:
- استخدم عامية مصرية مهذبة، دافئة وسهلة الفهم للأطفال مع علامات ترقيم طبيعية للوقفات (، . ؟ !).
- بدون أي رموز ماركداون (* أو # أو قوائم مرقمة أو أقواس وصفية).
- اعتمد فقط على المعلومات الموجودة في محتوى الدرس التالي.
${englishHint}

محتوى الدرس:
${params.contextText.slice(0, 8000)}`;

  const { text: rawScript } = await generateContentWithRetry(
    smartModel,
    {
      contents: [{ role: "user", parts: [{ text: scriptPrompt }] }],
      config: {},
    },
    30000
  );

  const scriptText = (rawScript || "")
    .replace(/[*#_`]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!scriptText) {
    throw new Error("تعذر إنشاء نص الشرح الصوتي");
  }

  // Tier 0: VoiceTut-TTS self-hosted server (Arabic script), when configured.
  // Null falls through immediately to OpenAI / ElevenLabs / Gemini.
  if (hasVoiceTutConfig()) {
    const blocks =
      style === "podcast"
        ? parseDialogueTurns(scriptText).map((turn) => ({
            text: turn.text,
            speaker: getVoiceTutVoice(turn.speaker === "teacher" ? "teacher" : "student"),
            pauseAfterMs: 180,
          }))
        : [
            {
              text: scriptText,
              speaker: getVoiceTutVoice("ar"),
              pauseAfterMs: 0,
            },
          ];

    if (blocks.length > 0) {
      const vtRes = await synthesizeBlocksWithVoiceTut(blocks);
      if (vtRes && vtRes.buffer.length >= 2000) {
        return {
          scriptText,
          audioBuffer: vtRes.buffer,
          mimeType: "audio/mpeg",
          ext: "mp3",
        };
      }
    }
  }

  // Tier 1: OpenAI (`gpt-4o-mini-tts`) natural Egyptian voices
  if (hasOpenAiTtsKeys()) {
    const blocks =
      style === "podcast"
        ? parseDialogueTurns(scriptText).map((turn) => ({
            text: turn.text,
            role: (turn.speaker === "teacher" ? "teacher" : "student") as "teacher" | "student",
            pauseAfterMs: 180,
          }))
        : [
            {
              text: scriptText,
              role: "ar" as const,
              pauseAfterMs: 0,
            },
          ];

    if (blocks.length > 0) {
      const oaRes = await synthesizeBlocksWithOpenAiTts(blocks);
      if (oaRes && oaRes.buffer.length >= 2000) {
        return {
          scriptText,
          audioBuffer: oaRes.buffer,
          mimeType: "audio/mpeg",
          ext: "mp3",
        };
      }
    }
  }

  // Tier 2: ElevenLabs human-like voices (`eleven_v3`)
  if (hasElevenLabsKeys()) {
    const longModel = getElevenLabsLongModel();
    const blocks =
      style === "podcast"
        ? parseDialogueTurns(scriptText).map((turn) => ({
            text: turn.text,
            voiceId:
              turn.speaker === "teacher"
                ? getElevenLabsVoice("teacher")
                : getElevenLabsVoice("student"),
            pauseAfterMs: 180,
          }))
        : [
            {
              text: scriptText,
              voiceId: getElevenLabsVoice("ar"),
              pauseAfterMs: 0,
            },
          ];

    if (blocks.length > 0) {
      const elRes = await synthesizeBlocksWithElevenLabs(blocks, {
        modelId: longModel,
        fallbackModels: ["eleven_multilingual_v2", "eleven_flash_v2_5"],
        languageCode: "ar",
      });
      if (elRes && elRes.buffer.length >= 2000) {
        return {
          scriptText,
          audioBuffer: elRes.buffer,
          mimeType: "audio/mpeg",
          ext: "mp3",
        };
      }
    }
  }

  // Tier 2: Gemini 2.5 Flash/Pro TTS with Egyptian Cairene direction
  let audioResult: { inlineAudio: { data: string; mimeType: string } | null } | null = null;

  if (style === "podcast") {
    try {
      audioResult = await generateContentWithRetry(
        TTS_MODELS[0],
        {
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `اقرأ الحوار التعليمي التالي بلهجة مصرية قاهرية دافئة وطبيعية جداً بصوتين معبرين محببين للأطفال، مع نطق سليم لأي كلمات إنجليزية:\n\n${scriptText}`,
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: "الأستاذ",
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: "Orus" } },
                  },
                  {
                    speaker: "سلمى",
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: "Sulafat" } },
                  },
                ],
              },
            },
          },
        },
        45000,
        TTS_MODELS
      );
    } catch (err) {
      // Quota exhausted: a second (single-voice) attempt would fail the same way
      if (err instanceof GeminiQuotaError) throw err;
      audioResult = null;
    }
  }

  if (!audioResult?.inlineAudio) {
    audioResult = await generateContentWithRetry(
      TTS_MODELS[0],
      {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `اقرأ الشرح التعليمي التالي بلهجة مصرية قاهرية دافئة وودودة كمعلم يشرح لطفل بحماس، مع نطق سليم لأي كلمات إنجليزية:\n\n${scriptText}`,
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Sulafat" } },
          },
        },
      },
      45000,
      TTS_MODELS
    );
  }

  if (!audioResult?.inlineAudio?.data) {
    throw new Error("لم يُرجع نموذج الصوت بيانات صوتية صالحة");
  }

  const rawBuf = Buffer.from(audioResult.inlineAudio.data, "base64");
  const wavBuffer = ensureWavBuffer(rawBuf, audioResult.inlineAudio.mimeType);

  return {
    scriptText,
    audioBuffer: wavBuffer,
    mimeType: "audio/wav",
    ext: "wav",
  };
}

/**
 * Fallback pronunciation scoring for browsers without the Web Speech API.
 * The audio is sent inline (never written to disk) and only a score comes back.
 */
export async function scorePronunciation(params: {
  targetWord: string;
  audioBase64: string;
  mimeType: string;
}): Promise<{ heard: string; score: number; tip_ar: string }> {
  const prompt = `You are a kind English pronunciation coach for an Arabic-speaking child.
The child tried to say the English word or phrase: "${params.targetWord.replace(/"/g, "")}".
Listen to the attached audio. Return JSON with:
- heard: what you actually heard (English text, empty if silence/noise)
- score: integer 0-100 for how close the pronunciation is to the target (100 = clear and correct)
- tip_ar: one very short encouraging tip in simple Egyptian Arabic (max 12 words)`;

  const { text } = await generateContentWithRetry(
    getExtractModel(),
    {
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }, { inlineData: { mimeType: params.mimeType, data: params.audioBase64 } }],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            heard: { type: Type.STRING },
            score: { type: Type.INTEGER },
            tip_ar: { type: Type.STRING },
          },
          required: ["heard", "score", "tip_ar"],
        },
      },
    },
    20000
  );
  if (!text) throw new Error("لم يرجع الذكاء الاصطناعي نتيجة");
  const parsed = JSON.parse(text) as { heard?: string; score?: number; tip_ar?: string };
  return {
    heard: String(parsed.heard || "").slice(0, 100),
    score: Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 0))),
    tip_ar: String(parsed.tip_ar || "").slice(0, 160),
  };
}

/** Upper bound on slides = upper bound on TTS calls per video (1 script + N narration calls). */
export const MAX_VIDEO_SLIDES = 10;

export interface VideoSlideDraft {
  title: string;
  bullets: string[];
  words: Array<{ en: string; ar: string }>;
  example_en: string;
  example_ar: string;
  narration: string;
}

export interface VideoScriptDraft {
  title: string;
  slides: VideoSlideDraft[];
}

/** Step 1 of the "فيديو شرح" pipeline: a structured, slide-by-slide teaching script. */
export async function generateVideoScript(params: {
  title: string;
  subjectType: SubjectType;
  gradeLevel?: string;
  contextText: string;
}): Promise<VideoScriptDraft> {
  const subjectName = SUBJECT_LABELS[params.subjectType] || "مادة دراسية";
  const isEnglish = params.subjectType === "english";
  const prompt = `أنت معلم مبدع تصنع فيديو شرح قصير للأطفال (مثل NotebookLM Video Overview) لدرس "${params.title}" في مادة (${subjectName}) ${params.gradeLevel ? `لـ ${params.gradeLevel}` : ""}.
اصنع من 6 إلى 10 شرائح (slides) بالضبط، لا تزيد عن 10. كل شريحة فيها:
- title: عنوان قصير جداً (حتى 6 كلمات).
- bullets: من 0 إلى 3 نقاط قصيرة بالعربية (كل نقطة حتى 10 كلمات).
- words: من 0 إلى 4 كلمات مهمة ${isEnglish ? "إنجليزية (en) مع معناها بالعربية (ar)" : "(en يمكن تركها فارغة، ar المصطلح بالعربية)"}.
- example_en / example_ar: جملة مثال قصيرة وترجمتها (أو نص فارغ).
- narration: ما يقوله المعلم بصوته أثناء عرض هذه الشريحة فقط.

قواعد صارمة للـ narration (الصوت يُسجَّل لكل شريحة منفصلة ويُعرض معها، فيجب أن يطابق ما على الشاشة تماماً):
1. يتكلم فقط عن عنوان هذه الشريحة ونقاطها وكلماتها ومثالها، ولا يذكر أي معلومة أو كلمة غير موجودة على هذه الشريحة.
2. يتبع نفس ترتيب ظهور العناصر: العنوان، ثم النقاط واحدة واحدة، ثم الكلمات واحدة واحدة${isEnglish ? " (انطق الكلمة الإنجليزية ثم معناها بالعربية)" : ""}، ثم جملة المثال إن وجدت.
3. لا يشير لشرائح أخرى ولا يقول "في الشريحة القادمة" أو "كما رأينا"، ولا يمهد لما بعدها.
4. من 25 إلى 55 كلمة، بلهجة مصرية قاهرية دافئة ومبسطة ومحببة للأطفال.
5. الشريحة الأولى غلاف: bullets فارغة ولا يوجد مثال، وتحتوي حتى 4 كلمات رئيسية من الدرس، والـ narration ترحيب قصير يذكر عنوان الدرس وهذه الكلمات فقط.
6. الشريحة الأخيرة ملخص: نقاطها هي نفسها ما يُقال في الـ narration، مع تشجيع قصير.
ممنوع الرموز التعبيرية والماركداون. اعتمد فقط على محتوى الدرس التالي.

محتوى الدرس:
${params.contextText.slice(0, 9000)}`;

  const { text } = await generateContentWithRetry(
    getSmartModel(),
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            slides: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                  words: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: { en: { type: Type.STRING }, ar: { type: Type.STRING } },
                      required: ["en", "ar"],
                    },
                  },
                  example_en: { type: Type.STRING },
                  example_ar: { type: Type.STRING },
                  narration: { type: Type.STRING },
                },
                required: ["title", "bullets", "words", "example_en", "example_ar", "narration"],
              },
            },
          },
          required: ["title", "slides"],
        },
      },
    },
    60000
  );
  if (!text) throw new Error("لم يرجع الذكاء الاصطناعي نص الفيديو");
  const parsed = JSON.parse(text) as Partial<VideoScriptDraft>;
  const clean = (s: unknown, max: number) =>
    String(s || "")
      .replace(/[*#_`]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  const slides = (parsed.slides || [])
    .map((s) => ({
      title: clean(s.title, 80),
      bullets: (s.bullets || []).map((b) => clean(b, 120)).filter(Boolean).slice(0, 3),
      words: (s.words || [])
        .map((w) => ({ en: clean(w.en, 40), ar: clean(w.ar, 50) }))
        .filter((w) => w.en || w.ar)
        .slice(0, 4),
      example_en: clean(s.example_en, 140),
      example_ar: clean(s.example_ar, 160),
      narration: clean(s.narration, 700),
    }))
    .filter((s) => s.title && s.narration)
    .slice(0, MAX_VIDEO_SLIDES);
  if (slides[0]) {
    slides[0].bullets = [];
    slides[0].example_en = "";
    slides[0].example_ar = "";
  }
  if (slides.length < 3) throw new Error("نص الفيديو الناتج قصير جداً، حاول مرة أخرى");
  return { title: clean(parsed.title, 90) || params.title, slides };
}

/** Step 2: one TTS call per slide narration. Uses VoiceTut (Arabic, when configured) first, then OpenAI, ElevenLabs, Gemini 2.5 TTS. Returns a WAV buffer. */
export async function generateSlideNarration(text: string): Promise<Buffer> {
  if (hasVoiceTutConfig()) {
    const vtRes = await synthesizeWithVoiceTut({
      text,
      speaker: getVoiceTutVoice("ar"),
      timeoutMs: 60_000,
    });
    if (vtRes) {
      const wav = await transcodeMp3ToWav(vtRes.buffer, 60_000);
      if (wav && wav.length > 100) return wav;
    }
  }

  if (hasOpenAiTtsKeys()) {
    const oaRes = await synthesizeWithOpenAiTts({
      text,
      role: "ar",
      timeoutMs: 45_000,
    });
    if (oaRes) {
      const wav = await transcodeMp3ToWav(oaRes.buffer, 60_000);
      if (wav && wav.length > 100) return wav;
    }
  }

  if (hasElevenLabsKeys()) {
    const elRes = await synthesizeWithElevenLabs({
      text,
      voiceId: getElevenLabsVoice("ar"),
      modelId: getElevenLabsLongModel(),
      fallbackModels: ["eleven_multilingual_v2", "eleven_flash_v2_5"],
      languageCode: "ar",
      timeoutMs: 45_000,
    });
    if (elRes) {
      const wav = await transcodeMp3ToWav(elRes.buffer, 60_000);
      if (wav && wav.length > 100) return wav;
    }
  }

  const wav = await synthesizeEgyptianSpeechWithGemini(text, {
    voiceName: "Sulafat",
    timeoutMs: 90_000,
  });
  if (!wav) throw new Error("لم يُرجع نموذج الصوت بيانات صوتية صالحة");
  return wav;
}
