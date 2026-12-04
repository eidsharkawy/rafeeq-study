/**
 * Runs once when the server starts. Keeps every lesson summary's spoken audio up to date:
 * a sweep shortly after boot (also fills in summaries written outside the app) and then hourly.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SUMMARY_AUDIO_SWEEP === "off") return;
  const run = async () => {
    try {
      const { sweepSummaryAudio } = await import("./lib/summary-audio");
      const n = sweepSummaryAudio();
      if (n > 0) console.log(`[summary-audio] queued ${n} summaries`);
    } catch (err) {
      console.error("[summary-audio] sweep failed", err instanceof Error ? err.message : err);
    }
  };
  const first = setTimeout(run, 30_000);
  first.unref?.();
  const every = setInterval(run, 60 * 60 * 1000);
  every.unref?.();
}
