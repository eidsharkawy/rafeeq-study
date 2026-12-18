/**
 * Server error capture (Wonder audit B3): every unhandled request error is
 * logged in a structured line, and — when ALERT_WEBHOOK_URL is configured —
 * also posted to that webhook so a dead server or a failing backup is seen
 * without opening the parent dashboard. No external service is required;
 * without the env var this is log-only.
 */
export async function onRequestError(
  err: unknown,
  request: { path?: string; method?: string },
  context: { routerKind?: string; routePath?: string }
) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(
    `[server-error] ${request.method || "?"} ${request.path || context.routePath || "?"} :: ${message}`
  );
  const webhook = process.env.ALERT_WEBHOOK_URL;
  if (!webhook) return;
  try {
    await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: `Rafiq server error: ${request.method || "?"} ${request.path || "?"} — ${message.slice(0, 300)}`,
      }),
    });
  } catch {
    // Alerting must never break error handling itself.
  }
}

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
