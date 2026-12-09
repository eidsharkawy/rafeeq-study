/**
 * Pure ElevenLabs configuration, text chunking, and dialogue parsing helpers.
 * Zero Node/Next globals so both Next.js and `node --experimental-strip-types --test` can import directly.
 */

export const DEFAULT_VOICE_AR = "EXAVITQu4vr4xnSDxMaL"; // Sarah - warm expressive multilingual
export const DEFAULT_VOICE_TEACHER = "TX3LPaxmHKxFdv7VOQHJ"; // Liam - warm friendly teacher
export const DEFAULT_VOICE_STUDENT = "EXAVITQu4vr4xnSDxMaL"; // Sarah - bright curious student
export const DEFAULT_VOICE_EN_US = "EXAVITQu4vr4xnSDxMaL"; // Sarah - clear American English
export const DEFAULT_VOICE_EN_GB = "Xb7hH8MSUJpSbSDYk0k2"; // Alice - clear British English

export const DEFAULT_MODEL_LONG = "eleven_v3";
export const DEFAULT_MODEL_SHORT = "eleven_flash_v2_5";

export type ElevenLabsVoiceRole = "ar" | "teacher" | "student" | "en-US" | "en-GB";

export interface DialogueTurn {
  speaker: "teacher" | "student";
  text: string;
}

/**
 * Split long narration into ElevenLabs-safe chunks along natural paragraph and sentence breaks
 * without cutting words mid-token.
 */
export function splitTextForElevenLabs(rawText: string, maxChars = 1600): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const limit = Math.max(120, maxChars);
  if (normalized.length <= limit) return [normalized];

  const chunks: string[] = [];
  const paragraphs = normalized.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  let current = "";

  const pushCurrent = () => {
    const clean = current.replace(/\s+/g, " ").trim();
    if (clean) chunks.push(clean);
    current = "";
  };

  const splitSentencePieces = (text: string): string[] => {
    const rawSentences = text
      .split(/(?<=[.!?؟۔\n])\s+|(?<=،)\s+(?=.{20,})/)
      .map((s) => s.trim())
      .filter(Boolean);
    const out: string[] = [];
    for (const s of rawSentences) {
      if (s.length <= limit) {
        out.push(s);
        continue;
      }
      const words = s.split(/\s+/);
      let line = "";
      for (const word of words) {
        if (word.length > limit) {
          if (line) {
            out.push(line);
            line = "";
          }
          for (let i = 0; i < word.length; i += limit) {
            out.push(word.slice(i, i + limit));
          }
          continue;
        }
        const candidate = line ? `${line} ${word}` : word;
        if (candidate.length <= limit) {
          line = candidate;
        } else {
          if (line) out.push(line);
          line = word;
        }
      }
      if (line) out.push(line);
    }
    return out;
  };

  for (const para of paragraphs) {
    const pieces = splitSentencePieces(para);
    for (const piece of pieces) {
      const candidate = current ? `${current} ${piece}` : piece;
      if (candidate.length <= limit) {
        current = candidate;
      } else {
        pushCurrent();
        current = piece;
      }
    }
    pushCurrent();
  }
  pushCurrent();

  return chunks;
}

const TEACHER_PREFIX_RE = /^(?:الأستاذ|الاستاذ|المعلم|أستاذ|Teacher)\s*[:：\-]\s*(.+)$/i;
const STUDENT_PREFIX_RE = /^(?:سلمى|الطالبة|سلمي|Salma|Student)\s*[:：\-]\s*(.+)$/i;

/**
 * Parse a two-speaker script (`الأستاذ: ...` / `سلمى: ...`) into consecutive merged turns.
 */
export function parseDialogueTurns(scriptText: string): DialogueTurn[] {
  const lines = scriptText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[*#_`]/g, "").trim())
    .filter(Boolean);

  const turns: DialogueTurn[] = [];
  for (const line of lines) {
    let speaker: "teacher" | "student" | null = null;
    let body = line;

    const tm = line.match(TEACHER_PREFIX_RE);
    const sm = line.match(STUDENT_PREFIX_RE);
    if (tm) {
      speaker = "teacher";
      body = tm[1].trim();
    } else if (sm) {
      speaker = "student";
      body = sm[1].trim();
    } else if (turns.length > 0) {
      speaker = turns[turns.length - 1].speaker;
    } else {
      speaker = "teacher";
    }

    if (!body) continue;
    const prev = turns[turns.length - 1];
    if (prev && prev.speaker === speaker) {
      prev.text = `${prev.text} ${body}`;
    } else {
      turns.push({ speaker, text: body });
    }
  }
  return turns;
}

export type ElevenLabsErrorKind =
  | "unauthorized" | "payment_required" | "quota" | "rate_limit" | "model_error" | "other";

/**
 * Classify an ElevenLabs error response. Quota exhaustion arrives as HTTP 401
 * with code "quota_exceeded" — it must be checked BEFORE the generic 401
 * branch, otherwise an empty balance looks like a bad key and the caller
 * silently falls back to a robotic voice forever.
 */
export function classifyElevenLabsError(status: number, detail: string): ElevenLabsErrorKind {
  const lower = String(detail || "").toLowerCase();
  if (lower.includes("quota") || lower.includes("credit") || lower.includes("character_limit")) return "quota";
  if (status === 401) return "unauthorized";
  if (status === 402) return "payment_required";
  if (status === 429 || lower.includes("too_many_concurrent") || lower.includes("concurrent")) return "rate_limit";
  if (status === 400 || status === 404 || lower.includes("model")) return "model_error";
  return "other";
}

/** Credits remaining parsed from a quota_exceeded message, when present. */
export function parseElevenLabsCreditsRemaining(detail: string): number | null {
  const m = String(detail || "").match(/(\d+)\s+credits?\s+remaining/i);
  return m ? Number(m[1]) : null;
}

/** Human Arabic explanation of why the natural voice could not be used. */
export function elevenLabsFallbackReason(kind: ElevenLabsErrorKind | null): string {
  switch (kind) {
    case "quota": return "رصيد ElevenLabs خلص، فالصوت الطبيعي واقف لحد ما الرصيد يتجدد";
    case "payment_required": return "ElevenLabs محتاج تجديد اشتراك أو رصيد عشان الصوت الطبيعي يشتغل";
    case "unauthorized": return "مفتاح ElevenLabs مش مقبول، محتاج مراجعة من ولي الأمر";
    case "rate_limit": return "ElevenLabs مشغول دلوقتي، هنحاول تاني بعد شوية";
    case "model_error": return "موديل أو صوت ElevenLabs مش متاح، هنحاول تاني";
    default: return "الصوت الطبيعي (ElevenLabs) ما اشتغلش المرة دي، هنحاول تاني تلقائياً";
  }
}
