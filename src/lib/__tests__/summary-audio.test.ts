import { describe, expect, it } from "vitest";
import {
  normalizeEdgeRate,
  resolveSummaryAudioState,
  shouldPollSummaryAudio,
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
