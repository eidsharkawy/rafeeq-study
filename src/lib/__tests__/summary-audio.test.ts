import { describe, expect, it } from "vitest";
import {
  normalizeEdgeRate,
  resolveSummaryAudioState,
  shouldPollSummaryAudio,
  shouldShowFloatingSummaryAudio,
} from "../summary-audio-core";

describe("normalizeEdgeRate", () => {
  it("signs a bare rate so edge_tts accepts it", () => {
    // Regression: edge_tts raises ValueError: Invalid rate '0%'.
    expect(normalizeEdgeRate("0%")).toBe("+0%");
    expect(normalizeEdgeRate("10%")).toBe("+10%");
  });

  it("keeps already signed rates unchanged", () => {
    expect(normalizeEdgeRate("+0%")).toBe("+0%");
    expect(normalizeEdgeRate("-18%")).toBe("-18%");
    expect(normalizeEdgeRate("-5%")).toBe("-5%");
  });
});

describe("resolveSummaryAudioState", () => {
  const base = {
    fresh: false,
    hasPlayableFile: false,
    pending: false,
    recentlyFailed: false,
    hasFailedRecord: false,
  };

  it("shows the bar immediately when audio is fresh", () => {
    expect(resolveSummaryAudioState({ ...base, fresh: true, hasPlayableFile: true })).toBe("ready");
  });

  it("keeps an older playable file ready while regeneration is pending or failed", () => {
    expect(resolveSummaryAudioState({ ...base, hasPlayableFile: true, pending: true })).toBe("ready");
    expect(
      resolveSummaryAudioState({ ...base, hasPlayableFile: true, recentlyFailed: true, hasFailedRecord: true })
    ).toBe("ready");
  });

  it("is pending while generating with no playable file", () => {
    expect(resolveSummaryAudioState({ ...base, pending: true })).toBe("pending");
  });

  it("is failed (not pending forever) after a generation failure", () => {
    expect(resolveSummaryAudioState({ ...base, recentlyFailed: true })).toBe("failed");
    expect(resolveSummaryAudioState({ ...base, hasFailedRecord: true })).toBe("failed");
  });

  it("is none when nothing exists yet", () => {
    expect(resolveSummaryAudioState(base)).toBe("none");
  });
});

describe("shouldPollSummaryAudio", () => {
  it("keeps polling until ready so the bar appears without a manual refresh", () => {
    expect(shouldPollSummaryAudio("pending")).toBe(true);
    expect(shouldPollSummaryAudio("failed")).toBe(true);
    expect(shouldPollSummaryAudio("none")).toBe(true);
    expect(shouldPollSummaryAudio("ready")).toBe(false);
  });
});

import {
  isNaturalSummaryVoice,
  shouldRetryNaturalVoice,
  FALLBACK_RETRY_AFTER_MS,
} from "../summary-audio-core";
import {
  classifyElevenLabsError,
  parseElevenLabsCreditsRemaining,
} from "../elevenlabs-core";

describe("natural voice (ElevenLabs) fallback handling", () => {
  it("quota_exceeded arrives as 401 but is classified as quota, not unauthorized", () => {
    const detail = '{"detail":{"code":"quota_exceeded","message":"This request exceeds your quota of 10000. You have 0 credits remaining"}}';
    expect(classifyElevenLabsError(401, detail)).toBe("quota");
    expect(parseElevenLabsCreditsRemaining(detail)).toBe(0);
    expect(classifyElevenLabsError(401, "invalid api key")).toBe("unauthorized");
    expect(classifyElevenLabsError(429, "too_many_concurrent_requests")).toBe("rate_limit");
  });

  it("openai and elevenlabs voice labels count as natural", () => {
    expect(isNaturalSummaryVoice("openai:gpt-4o-mini-tts:coral")).toBe(true);
    expect(isNaturalSummaryVoice("elevenlabs:eleven_v3:EXAVITQu4vr4xnSDxMaL")).toBe(true);
    expect(isNaturalSummaryVoice("ar-EG-SalmaNeural+en-US-AriaNeural")).toBe(false);
    expect(isNaturalSummaryVoice("gemini-tts:Sulafat")).toBe(false);
    expect(isNaturalSummaryVoice("")).toBe(false);
  });

  it("fallback audio retries the natural voice after the backoff, not every view", () => {
    const now = Date.parse("2026-12-09T18:00:00Z");
    const base = { voice: "ar-EG-SalmaNeural+en-US-AriaNeural", hasNaturalVoiceKeys: true, nowMs: now };
    expect(shouldRetryNaturalVoice({ ...base, updatedAt: new Date(now - 1000).toISOString() })).toBe(false);
    expect(shouldRetryNaturalVoice({ ...base, updatedAt: new Date(now - FALLBACK_RETRY_AFTER_MS).toISOString() })).toBe(true);
    expect(shouldRetryNaturalVoice({ ...base, voice: "openai:gpt-4o-mini-tts:coral", updatedAt: null })).toBe(false);
    expect(shouldRetryNaturalVoice({ ...base, voice: "elevenlabs:eleven_v3:x", updatedAt: null })).toBe(false);
    expect(shouldRetryNaturalVoice({ ...base, hasNaturalVoiceKeys: false, updatedAt: null })).toBe(false);
    expect(shouldRetryNaturalVoice({ voice: "ar-EG-SalmaNeural", hasElevenLabsKeys: true, updatedAt: null })).toBe(true);
  });
});


describe("shouldShowFloatingSummaryAudio", () => {
  it("appears only after playback starts and remains while paused", () => {
    expect(shouldShowFloatingSummaryAudio({ started: false, ended: false, failed: false })).toBe(false);
    expect(shouldShowFloatingSummaryAudio({ started: true, ended: false, failed: false })).toBe(true);
  });

  it("disappears when playback ends or fails", () => {
    expect(shouldShowFloatingSummaryAudio({ started: true, ended: true, failed: false })).toBe(false);
    expect(shouldShowFloatingSummaryAudio({ started: true, ended: false, failed: true })).toBe(false);
  });
});
