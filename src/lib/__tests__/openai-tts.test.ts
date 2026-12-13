import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_OPENAI_TTS_MODEL,
  DEFAULT_OPENAI_VOICE_AR,
  DEFAULT_OPENAI_VOICE_EN_GB,
  DEFAULT_OPENAI_VOICE_STUDENT,
  classifyOpenAiTtsError,
  instructionsForOpenAiRole,
  openAiTtsFallbackReason,
  splitTextForOpenAiTts,
} from "../openai-tts-core";
import {
  getOpenAiApiKeys,
  getOpenAiTtsConfigSignature,
  getOpenAiVoice,
  hasOpenAiTtsKeys,
} from "../openai-tts";

describe("openai-tts-core", () => {
  it("classifies quota, unauthorized, rate_limit, model_error, and other errors accurately", () => {
    expect(
      classifyOpenAiTtsError(
        429,
        '{"error":{"code":"insufficient_quota","message":"You exceeded your current quota"}}'
      )
    ).toBe("quota");
    expect(classifyOpenAiTtsError(403, "billing_hard_limit_reached")).toBe("quota");
    expect(classifyOpenAiTtsError(401, '{"error":{"code":"invalid_api_key"}}')).toBe("unauthorized");
    expect(classifyOpenAiTtsError(429, "Rate limit reached")).toBe("rate_limit");
    expect(classifyOpenAiTtsError(404, "model_not_found")).toBe("model_error");
    expect(classifyOpenAiTtsError(500, "internal server error")).toBe("other");
  });

  it("provides clear Arabic fallback messages for every error category", () => {
    expect(openAiTtsFallbackReason("quota")).toContain("رصيد OpenAI");
    expect(openAiTtsFallbackReason("unauthorized")).toContain("غير صالح");
    expect(openAiTtsFallbackReason("rate_limit")).toContain("ضغط مؤقت");
    expect(openAiTtsFallbackReason("model_error")).toContain("موديل الصوت");
    expect(openAiTtsFallbackReason("other")).toContain("OpenAI");
  });

  it("builds role-specific simple-Fusha Arabic and English instructions", () => {
    const ar = instructionsForOpenAiRole("ar");
    const arSlow = instructionsForOpenAiRole("ar", true);
    const student = instructionsForOpenAiRole("student");
    const enUs = instructionsForOpenAiRole("en-US", true);
    const enGb = instructionsForOpenAiRole("en-GB");

    expect(ar).toContain("Modern Standard Arabic (Fusha)");
    expect(arSlow).toContain("slowly");
    expect(student).toContain("child student");
    expect(enUs).toContain("American English");
    expect(enUs).toContain("slowly");
    expect(enGb).toContain("British English");
  });

  it("splits long text cleanly on sentence and word boundaries with no empty chunks", () => {
    const short = "أهلاً يا بطل!";
    expect(splitTextForOpenAiTts(short)).toEqual([short]);
    expect(splitTextForOpenAiTts("   ")).toEqual([]);

    const sentence = "هذه جملة تعليمية واضحة تشرح مفهوم الخريطة للطلاب. ";
    const longText = sentence.repeat(12);
    const chunks = splitTextForOpenAiTts(longText, 180);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      expect(c.length).toBeGreaterThan(0);
      expect(c.length).toBeLessThanOrEqual(180);
    }
  });
});

describe("openai-tts env helpers", () => {
  const savedSingle = process.env.OPENAI_API_KEY;
  const savedMulti = process.env.OPENAI_API_KEYS;
  const savedModel = process.env.OPENAI_TTS_MODEL;
  const savedAr = process.env.OPENAI_TTS_VOICE_AR;

  afterEach(() => {
    if (savedSingle === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = savedSingle;
    if (savedMulti === undefined) delete process.env.OPENAI_API_KEYS;
    else process.env.OPENAI_API_KEYS = savedMulti;
    if (savedModel === undefined) delete process.env.OPENAI_TTS_MODEL;
    else process.env.OPENAI_TTS_MODEL = savedModel;
    if (savedAr === undefined) delete process.env.OPENAI_TTS_VOICE_AR;
    else process.env.OPENAI_TTS_VOICE_AR = savedAr;
  });

  it("parses, unquotes, deduplicates keys and detects availability", () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEYS;
    expect(getOpenAiApiKeys()).toEqual([]);
    expect(hasOpenAiTtsKeys()).toBe(false);

    process.env.OPENAI_API_KEY = '"dummy-key-alpha"';
    process.env.OPENAI_API_KEYS = "'dummy-key-alpha', dummy-key-beta ; dummy-key-gamma";
    expect(getOpenAiApiKeys()).toEqual([
      "dummy-key-alpha",
      "dummy-key-beta",
      "dummy-key-gamma",
    ]);
    expect(hasOpenAiTtsKeys()).toBe(true);
  });

  it("resolves default voices, custom overrides, and config signature", () => {
    delete process.env.OPENAI_TTS_MODEL;
    delete process.env.OPENAI_TTS_VOICE_AR;
    expect(getOpenAiVoice("ar")).toBe(DEFAULT_OPENAI_VOICE_AR);
    expect(getOpenAiVoice("student")).toBe(DEFAULT_OPENAI_VOICE_STUDENT);
    expect(getOpenAiVoice("en-GB")).toBe(DEFAULT_OPENAI_VOICE_EN_GB);
    expect(getOpenAiTtsConfigSignature()).toBe(`${DEFAULT_OPENAI_TTS_MODEL}:${DEFAULT_OPENAI_VOICE_AR}`);

    process.env.OPENAI_TTS_MODEL = "tts-1";
    process.env.OPENAI_TTS_VOICE_AR = "ash";
    expect(getOpenAiTtsConfigSignature()).toBe("tts-1:ash");
  });
});
