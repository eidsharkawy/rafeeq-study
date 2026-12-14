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

/** True when a stored summary-audio voice label is a natural voice (Phonon, OpenAI, ElevenLabs, or legacy VoiceTut rows). */
export function isNaturalSummaryVoice(voice: string | null | undefined): boolean {
  const v = String(voice || "");
  return v.startsWith("phonon:") || v.startsWith("voicetut:") || v.startsWith("openai:") || v.startsWith("elevenlabs:");
}

/** How long a fallback (non-natural) summary stays before auto-retrying a natural voice. */
export const FALLBACK_RETRY_AFTER_MS = 6 * 60 * 60 * 1000;

/**
 * A fallback-voice file is playable but NOT fresh: it must be regenerated
 * with a natural voice once available. Retry is spaced out so a dead
 * quota does not trigger a full re-synthesis on every page view; a manual
 * rebuild button bypasses the wait.
 */
export function shouldRetryNaturalVoice(input: {
  voice: string | null | undefined;
  hasNaturalVoiceKeys?: boolean;
  hasElevenLabsKeys?: boolean;
  updatedAt: string | null | undefined;
  nowMs?: number;
}): boolean {
  const hasKeys = input.hasNaturalVoiceKeys ?? input.hasElevenLabsKeys ?? false;
  if (!hasKeys) return false;
  if (isNaturalSummaryVoice(input.voice)) return false;
  const updated = input.updatedAt ? Date.parse(input.updatedAt) : NaN;
  if (!Number.isFinite(updated)) return true;
  return (input.nowMs ?? Date.now()) - updated >= FALLBACK_RETRY_AFTER_MS;
}

/** Floating summary controls stay available after playback starts, including while paused, and disappear at the end or on error. */
export function shouldShowFloatingSummaryAudio(input: {
  started: boolean;
  ended: boolean;
  failed: boolean;
}): boolean {
  return input.started && !input.ended && !input.failed;
}
