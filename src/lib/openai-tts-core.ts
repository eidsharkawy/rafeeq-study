/**
 * Pure OpenAI TTS configuration, error classification, instructions, and chunking helpers.
 * Zero Node/Next globals so unit tests can import directly.
 */

export const DEFAULT_OPENAI_TTS_MODEL = "gpt-4o-mini-tts";
export const FALLBACK_OPENAI_TTS_MODEL = "tts-1";

export const DEFAULT_OPENAI_VOICE_AR = "coral";
export const DEFAULT_OPENAI_VOICE_TEACHER = "coral";
export const DEFAULT_OPENAI_VOICE_STUDENT = "nova";
export const DEFAULT_OPENAI_VOICE_EN_US = "coral";
export const DEFAULT_OPENAI_VOICE_EN_GB = "fable";

export const OPENAI_TTS_MAX_CHUNK_CHARS = 1100;

export type OpenAiVoiceRole = "ar" | "teacher" | "student" | "en-US" | "en-GB";
export type OpenAiTtsErrorKind = "quota" | "unauthorized" | "rate_limit" | "model_error" | "other";

/** Classify OpenAI speech API errors (quota checked before generic HTTP status). */
export function classifyOpenAiTtsError(status: number, bodyText: string): OpenAiTtsErrorKind {
  const lower = String(bodyText || "").toLowerCase();
  if (
    lower.includes("insufficient_quota") ||
    lower.includes("billing_hard_limit_reached") ||
    lower.includes("billing_not_active") ||
    lower.includes("exceeded your current quota")
  ) {
    return "quota";
  }
  if (status === 401 || lower.includes("invalid_api_key")) {
    return "unauthorized";
  }
  if (status === 429) {
    return "rate_limit";
  }
  if (status === 404 || status === 400 || lower.includes("model_not_found")) {
    return "model_error";
  }
  return "other";
}

/** Human-friendly Arabic explanation shown if OpenAI TTS temporarily falls back. */
export function openAiTtsFallbackReason(kind: OpenAiTtsErrorKind): string {
  switch (kind) {
    case "quota":
      return "رصيد OpenAI خلص، فالصوت الطبيعي واقف مؤقتاً لحد ما الرصيد يتجدد";
    case "unauthorized":
      return "مفتاح OpenAI غير صالح أو مرفوض";
    case "rate_limit":
      return "ضغط مؤقت على OpenAI، هنحاول تاني تلقائياً";
    case "model_error":
      return "موديل الصوت في OpenAI مش متاح مؤقتاً";
    default:
      return "الصوت الطبيعي (OpenAI) ما اشتغلش المرة دي، هنحاول تاني تلقائياً";
  }
}

/** Delivery style instructions sent to `gpt-4o-mini-tts` for each voice role. */
export function instructionsForOpenAiRole(role: OpenAiVoiceRole, slow?: boolean): string {
  switch (role) {
    case "student":
      return [
        "Speak in a bright, enthusiastic, natural simple Modern Standard Arabic (Fusha) child student voice.",
        "Sound curious and expressive, pronounce any English terms clearly, and read only the provided text.",
        slow ? "Speak slowly and clearly." : "",
      ]
        .filter(Boolean)
        .join(" ");
    case "en-US":
      return slow
        ? "Speak as a warm American English teacher, very slowly and clearly, articulating each syllable for a child learner. Read only the provided text."
        : "Speak as a warm, encouraging American English teacher with clear natural pronunciation. Read only the provided text.";
    case "en-GB":
      return slow
        ? "Speak as a warm British English teacher, very slowly and clearly, articulating each syllable for a child learner. Read only the provided text."
        : "Speak as a warm, encouraging British English teacher with clear natural pronunciation. Read only the provided text.";
    case "teacher":
    case "ar":
    default:
      return [
        "Speak in a warm, friendly simple Modern Standard Arabic (Fusha) teacher voice explaining gently to a child, with natural breathing and pauses.",
        "Pronounce any embedded English words cleanly with proper English pronunciation.",
        slow ? "Speak slowly and distinctly word by word." : "",
        "Read only the provided text verbatim without adding introductions.",
      ]
        .filter(Boolean)
        .join(" ");
  }
}

/**
 * Split long narration into OpenAI TTS-safe chunks along paragraph, sentence, and word boundaries
 * without cutting words mid-token or returning empty chunks.
 */
export function splitTextForOpenAiTts(
  text: string,
  maxChars = OPENAI_TTS_MAX_CHUNK_CHARS
): string[] {
  const normalized = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const limit = Math.max(80, maxChars);
  if (normalized.length <= limit) return [normalized];

  const chunks: string[] = [];
  const paragraphs = normalized.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  let current = "";

  const pushCurrent = () => {
    const clean = current.replace(/\s+/g, " ").trim();
    if (clean) chunks.push(clean);
    current = "";
  };

  const splitSentencePieces = (segment: string): string[] => {
    const rawSentences = segment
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
    for (const piece of splitSentencePieces(para)) {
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
