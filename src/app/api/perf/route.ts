import { NextResponse } from "next/server";
import { recordPerfEvent } from "@/lib/perf-ideas";
import { SLOW_PAGE_MS } from "@/lib/perf-core";
import { allowRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Client perf/error beacon. Stores only route + timing / a short sanitized
 * message — no child ids, no query strings, no personal data.
 */
export async function POST(request: Request) {
  if (!allowRequest("perf-beacon", 120, 60 * 1000)) {
    return NextResponse.json({ ok: true });
  }
  try {
    const body = (await request.json()) as { kind?: string; route?: string; ms?: number; message?: string };
    if (body.kind === "slow" && Number(body.ms) >= SLOW_PAGE_MS) {
      recordPerfEvent("slow", String(body.route || "/"), Number(body.ms), "");
    } else if (body.kind === "error" && body.message) {
      recordPerfEvent("error", String(body.route || "/"), 0, String(body.message));
    }
  } catch {
    /* beacon must never break the page */
  }
  return NextResponse.json({ ok: true });
}
