import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// concat/master needs ffmpeg; in unit tests just join the clips.
vi.mock("../media-storage", () => ({
  concatAndMasterMp3Clips: async (
    clips: Array<{ buffer: Buffer; pauseAfterMs?: number }>
  ) => Buffer.concat(clips.map((c) => c.buffer)),
}));

import { isNaturalSummaryVoice } from "../summary-audio-core";
import {
  getVoiceTutVoice,
  hasVoiceTutConfig,
  resetVoiceTutStateForTests,
  synthesizeBlocksWithVoiceTut,
  synthesizeWithVoiceTut,
} from "../voicetut-tts";

const ENV_KEYS = [
  "VOICETUT_TTS_URL",
  "VOICETUT_TTS_TOKEN",
  "VOICETUT_VOICE_AR",
  "VOICETUT_VOICE_TEACHER",
  "VOICETUT_VOICE_STUDENT",
] as const;

let savedEnv: Record<string, string | undefined> = {};
let fetchMock: ReturnType<typeof vi.fn>;

function healthOk(): Response {
  return new Response(JSON.stringify({ ok: true, gpu: true, speakers: ["Ahmed", "Yara"] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mp3Ok(bytes = 1000): Response {
  return new Response(new Uint8Array(bytes).fill(7), {
    status: 200,
    headers: { "Content-Type": "audio/mpeg" },
  });
}

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  resetVoiceTutStateForTests();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  resetVoiceTutStateForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("VoiceTut config", () => {
  it("is disabled without VOICETUT_TTS_URL and defaults speakers to Ahmed/Yara", () => {
    expect(hasVoiceTutConfig()).toBe(false);
    expect(getVoiceTutVoice("ar")).toBe("Ahmed");
    expect(getVoiceTutVoice("teacher")).toBe("Ahmed");
    expect(getVoiceTutVoice("student")).toBe("Yara");

    process.env.VOICETUT_TTS_URL = "https://voicetut.example.com/";
    process.env.VOICETUT_VOICE_STUDENT = "Mariam";
    expect(hasVoiceTutConfig()).toBe(true);
    expect(getVoiceTutVoice("student")).toBe("Mariam");
  });

  it("returns null without any fetch when unconfigured (fallback chain untouched)", async () => {
    await expect(synthesizeWithVoiceTut({ text: "أهلاً يا بطل" })).resolves.toBeNull();
    await expect(
      synthesizeBlocksWithVoiceTut([{ text: "أهلاً يا بطل" }])
    ).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("synthesizeWithVoiceTut", () => {
  it("health-checks, then POSTs /v1/tts with Bearer token and returns the MP3", async () => {
    process.env.VOICETUT_TTS_URL = "https://voicetut.example.com/";
    process.env.VOICETUT_TTS_TOKEN = "test-token";
    fetchMock
      .mockResolvedValueOnce(healthOk())
      .mockResolvedValueOnce(mp3Ok(1234));

    const res = await synthesizeWithVoiceTut({ text: "ازيك عامل ايه؟", speed: 0.9 });

    expect(res?.speaker).toBe("Ahmed");
    expect(res?.buffer.length).toBe(1234);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [healthUrl, healthInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(healthUrl).toBe("https://voicetut.example.com/health");
    expect(healthInit.method).toBe("GET");

    const [ttsUrl, ttsInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(ttsUrl).toBe("https://voicetut.example.com/v1/tts");
    expect(ttsInit.method).toBe("POST");
    expect((ttsInit.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-token"
    );
    expect(JSON.parse(String(ttsInit.body))).toEqual({
      text: "ازيك عامل ايه؟",
      speaker: "Ahmed",
      speed: 0.9,
      format: "mp3",
    });
  });

  it("arms a cooldown on 5xx: the next call returns null immediately, no fetch", async () => {
    process.env.VOICETUT_TTS_URL = "https://voicetut.example.com";
    fetchMock
      .mockResolvedValueOnce(healthOk())
      .mockResolvedValueOnce(new Response("gpu busy", { status: 503 }));

    await expect(synthesizeWithVoiceTut({ text: "أهلاً" })).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(synthesizeWithVoiceTut({ text: "أهلاً تاني" })).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null (fallback) on network failure / timeout instead of throwing", async () => {
    process.env.VOICETUT_TTS_URL = "https://voicetut.example.com";
    fetchMock.mockRejectedValue(new Error("fetch failed"));

    await expect(
      synthesizeWithVoiceTut({ text: "أهلاً", timeoutMs: 8000 })
    ).resolves.toBeNull();
  });

  it("rejects tiny or non-MP3 payloads", async () => {
    process.env.VOICETUT_TTS_URL = "https://voicetut.example.com";
    fetchMock.mockResolvedValueOnce(healthOk()).mockResolvedValueOnce(mp3Ok(100));
    await expect(synthesizeWithVoiceTut({ text: "أهلاً" })).resolves.toBeNull();
  });
});

describe("synthesizeBlocksWithVoiceTut", () => {
  it("synthesizes sequentially (concurrency 1) and merges the clips", async () => {
    process.env.VOICETUT_TTS_URL = "https://voicetut.example.com";
    const order: string[] = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/health")) return healthOk();
      const body = JSON.parse(String(init?.body)) as { text: string; speaker: string };
      order.push(`${body.speaker}:${body.text}`);
      return mp3Ok(600);
    });

    const res = await synthesizeBlocksWithVoiceTut([
      { text: "الأستاذ بيشرح الدرس", role: "teacher", pauseAfterMs: 180 },
      { text: "الطالبة بتسأل سؤال", role: "student", pauseAfterMs: 0 },
    ]);

    expect(order).toEqual(["Ahmed:الأستاذ بيشرح الدرس", "Yara:الطالبة بتسأل سؤال"]);
    expect(res?.buffer.length).toBe(1200);
    expect(res?.speaker).toBe("Ahmed");
  });

  it("returns null as a whole when any block fails", async () => {
    process.env.VOICETUT_TTS_URL = "https://voicetut.example.com";
    fetchMock
      .mockResolvedValueOnce(healthOk())
      .mockResolvedValueOnce(mp3Ok(600))
      .mockResolvedValueOnce(new Response("boom", { status: 500 }));

    await expect(
      synthesizeBlocksWithVoiceTut([{ text: "واحد" }, { text: "اتنين" }])
    ).resolves.toBeNull();
  });
});

describe("summary voice label", () => {
  it("voicetut:Ahmed counts as a natural summary voice", () => {
    expect(isNaturalSummaryVoice("voicetut:Ahmed")).toBe(true);
    expect(isNaturalSummaryVoice("voicetut:Yara")).toBe(true);
  });
});
