import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { factSpeech } from "../times-content";

const root = process.cwd();
const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");

describe("Phonon everywhere (Arabic)", () => {
  it("/api/tts Arabic is Phonon-only with pending state; English is the only exception", () => {
    const src = read("src/app/api/tts/route.ts");
    const ar = src.slice(src.indexOf('if (accent === "ar-EG") {'), src.indexOf("// English exception"));
    expect(ar).toContain("synthesizeWithPhonon");
    expect(ar).not.toMatch(/Edge|ElevenLabs|OpenAi|google/i);
    expect(src).toContain("pending: accent === \"ar-EG\"");
    expect(src).toContain("ph-v2:");
  });

  it("no Arabic browser-robot fallback anywhere on the client", () => {
    for (const f of ["src/lib/kg-audio.ts", "src/components/games/DictationGame.tsx", "src/components/learn/ReadAloudButton.tsx"]) {
      expect(read(f), f).not.toContain("speechSynthesis");
      expect(read(f), f).not.toContain("SpeechSynthesisUtterance");
    }
    const tts = read("src/lib/tts.ts");
    const arabic = tts.slice(tts.indexOf("export async function speakArabicAudio"), tts.indexOf("export async function speakEnglishAudio"));
    expect(arabic).not.toContain("speechSynthesis");
    expect(arabic).toContain("phon-v2:");
  });

  it("summary, voice report, lesson audio and slide narration are Phonon-only", () => {
    for (const f of ["src/lib/summary-audio.ts", "src/lib/voice-report.ts", "src/lib/gemini.ts"]) {
      const src = read(f);
      expect(src, f).not.toMatch(/synthesizeWithEdgeTts|synthesizeBlocksWithOpenAiTts|synthesizeWithOpenAiTts|synthesizeBlocksWithElevenLabs|synthesizeWithElevenLabs|synthesizeEgyptianSpeechWithGemini/);
      expect(src, f).toContain("Phonon");
    }
    expect(read("src/lib/summary-audio.ts")).toContain("isPhononVoice(row.voice)");
    expect(read("src/lib/voice-report-core.ts")).toContain(":phonon:");
  });

  it("times-table facts speak Fusha via Phonon, not static Edge clips", () => {
    expect(factSpeech({ a: 2, b: 3 })).toBe("اثنان في ثلاثة يساوي ستة");
    expect(factSpeech({ a: 12, b: 12 })).toBe("اثنا عشر في اثنا عشر يساوي مئة وأربعة وأربعون".replace("مئة وأربعة", "مئة وأربعة"));
    const client = read("src/lib/times-client.ts");
    expect(client).not.toContain("factAudioSrc");
    expect(client).not.toContain("playStaticAudio");
  });
});
