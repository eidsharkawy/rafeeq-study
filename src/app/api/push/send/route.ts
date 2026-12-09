import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { sendDailyReminders, sendPushToFamily } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
/**
 * Parent presses «ابعت تذكير» OR an external cron calls with
 * header x-push-cron-secret = env PUSH_CRON_SECRET (daily, not Friday).
 */
export async function POST(request: Request) {
  const cronSecret = process.env.PUSH_CRON_SECRET || "";
  const given = request.headers.get("x-push-cron-secret") || "";
  if (cronSecret && given && given === cronSecret) {
    return NextResponse.json(await sendDailyReminders());
  }
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const body = (await request.json().catch(() => ({}))) as { test?: boolean };
  if (body.test) {
    return NextResponse.json(await sendPushToFamily(parent.id, {
      title: "رفيق المذاكرة 🔔", body: "الإشعارات شغالة على الجهاز ده ✅", url: "/",
    }));
  }
  return NextResponse.json(await sendDailyReminders(parent.id));
}
