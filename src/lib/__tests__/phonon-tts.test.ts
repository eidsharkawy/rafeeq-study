import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// concat/master needs ffmpeg; in unit tests just join the clips.
vi.mock("../media-storage", () => ({
  concatAndMasterMp3Clips: async (
    clips: Array<{ buffer: Buffer; pauseAfterMs?: number }>
  ) => Buffer.concat(clips.map((c) => c.buffer)),
}));

import { isNaturalSummaryVoice } from "../summary-audio-core";
import {
  getPhononConfigSignature,
  getPhononUrl,
  hasPhononConfig,
  resetPhononStateForTests,
  synthesizeBlocksWithPhonon,
  synthesizeWithPhonon,
} from "../phonon-tts";

let savedEnv: string | undefined;
let fetchMock: ReturnType<typeof vi.fn>;

function healthOk(): Response {
  return new Response(JSON.stringify({ status: "ok", model: "phonon-40m-ar" }), {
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
  savedEnv = process.env.PHONON_TTS_URL;
  delete process.env.PHONON_TTS_URL;
  resetPhononStateForTests();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  if (savedEnv === undefined) delete process.env.PHONON_TTS_URL;
  else process.env.PHONON_TTS_URL = savedEnv;
  resetPhononStateForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Phonon config", () => {
  it("defaults to the local service and can be disabled with off", () => {
    expect(hasPhononConfig()).toBe(true);
    expect(getPhononUrl()).toBe("http://127.0.0.1:8899");
    expect(getPhononConfigSignature()).toBe("phonon-v1:phonon-40m-ar");

    process.env.PHONON_TTS_URL = "off";
    expect(hasPhononConfig()).toBe(false);
    expect(getPhononUrl()).toBeNull();
  });

  it("returns null without any fetch when disabled (fallback chain untouched)", async () => {
    process.env.PHONON_TTS_URL = "off";
    await expect(synthesizeWithPhonon({ text: "أهلاً يا بطل" })).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("marks phonon voice labels as natural, legacy voicetut rows too", () => {
    expect(isNaturalSummaryVoice("phonon:phonon-40m-ar")).toBe(true);
    expect(isNaturalSummaryVoice("voicetut:Ahmed")).toBe(true);
    expect(isNaturalSummaryVoice("ar-EG-SalmaNeural+en-US")).toBe(false);
  });
});

describe("synthesizeWithPhonon", () => {
  it("health-checks then posts text and returns the mp3 buffer", async () => {
    fetchMock.mockResolvedValueOnce(healthOk()).mockResolvedValueOnce(mp3Ok(2048));
    const res = await synthesizeWithPhonon({ text: "مرحبًا بكم في رفيق" });
    expect(res?.model).toBe("phonon-40m-ar");
    expect(res?.buffer.length).toBe(2048);
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:8899/health");
    expect(fetchMock.mock.calls[1][0]).toBe("http://127.0.0.1:8899/v1/tts");
    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body.text).toBe("مرحبًا بكم في رفيق");
  });

  it("returns null and cools down when the service is down", async () => {
    fetchMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    await expect(synthesizeWithPhonon({ text: "أهلاً" })).resolves.toBeNull();
    const calls = fetchMock.mock.calls.length;
    await expect(synthesizeWithPhonon({ text: "أهلاً تاني" })).resolves.toBeNull();
    expect(fetchMock.mock.calls.length).toBe(calls); // cooldown: no new fetch
  });

  it("returns null on non-2xx synthesis", async () => {
    fetchMock
      .mockResolvedValueOnce(healthOk())
      .mockResolvedValueOnce(new Response("boom", { status: 500 }));
    await expect(synthesizeWithPhonon({ text: "أهلاً" })).resolves.toBeNull();
  });
});

describe("synthesizeBlocksWithPhonon", () => {
  it("synthesizes blocks sequentially and stitches them", async () => {
    fetchMock
      .mockResolvedValueOnce(healthOk())
      .mockResolvedValueOnce(mp3Ok(1000))
      .mockResolvedValueOnce(mp3Ok(1500));
    const res = await synthesizeBlocksWithPhonon([
      { text: "الفقرة الأولى", pauseAfterMs: 200 },
      { text: "الفقرة الثانية" },
    ]);
    expect(res?.buffer.length).toBe(2500);
  });

  it("returns null when any block fails so the caller falls back as a whole", async () => {
    fetchMock
      .mockResolvedValueOnce(healthOk())
      .mockResolvedValueOnce(mp3Ok(1000))
      .mockResolvedValueOnce(new Response("boom", { status: 500 }));
    await expect(
      synthesizeBlocksWithPhonon([{ text: "واحد" }, { text: "اتنين" }])
    ).resolves.toBeNull();
  });
});
