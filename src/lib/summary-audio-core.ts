export type SummaryAudioState = "ready" | "pending" | "failed" | "none";

/** edge_tts requires a signed rate ("+0%", "-18%"); a bare "0%" raises ValueError. */
export function normalizeEdgeRate(rate: string): string {
  const r = rate.trim();
  return /^[+-]/.test(r) ? r : `+${r}`;
}

/**
 * The player must keep polling until audio is ready: a failed/none state that
 * stops polling leaves the page stuck on "بيتجهّز" (or with no bar at all)
 * even after the server retries and finishes.
 */
export function shouldPollSummaryAudio(state: SummaryAudioState): boolean {
  return state === "pending" || state === "failed" || state === "none";
}

/**
 * A previously generated file stays playable while a newer version is being
 * made in the background, so the bar appears immediately instead of waiting
 * for regeneration (which may fail and leave the lesson with no audio).
 */
export function resolveSummaryAudioState(input: {
  fresh: boolean;
  hasPlayableFile: boolean;
  pending: boolean;
  recentlyFailed: boolean;
  hasFailedRecord: boolean;
}): SummaryAudioState {
  if (input.fresh || input.hasPlayableFile) return "ready";
  if (input.pending) return "pending";
  if (input.recentlyFailed || input.hasFailedRecord) return "failed";
  return "none";
}
