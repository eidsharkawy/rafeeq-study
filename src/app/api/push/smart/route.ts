import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { sendSmartReminders } from "@/lib/ten-more";

export const dynamic = "force-dynamic";

/**
 * Smart schedule reminders: an external scheduler (server cron) calls this
 * every few minutes with header x-push-cron-secret matching PUSH_CRON_SECRET,
 * and only children whose suggested study window starts within their lead
 * time get a push (once per window per day, never Friday). Without that
 * scheduler/secret configured, the parent button in the dashboard sends the
 * due reminders manually. No secret is created or returned here.
 */
export async function POST(request: Request) {
  const cronSecret = process.env.PUSH_CRON_SECRET || "";
  const given = request.headers.get("x-push-cron-secret") || "";
  if (cronSecret && given && given === cronSecret) {
    return NextResponse.json(await sendSmartReminders());
  }
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json(await sendSmartReminders(parent.id));
}
