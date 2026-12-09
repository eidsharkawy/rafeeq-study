import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { answerBedtimeItem, peekBedtimeReview, startBedtimeReview } from "@/lib/bedtime-review";

export const dynamic = "force-dynamic";

/** راجع قبل ما تنام: GET peek للكارت (من غير بناء)، POST start/answer. */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(peekBedtimeReview(access.childId!));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    itemId?: string;
    answer?: string;
  };
  if (body.action === "start") {
    return NextResponse.json(startBedtimeReview(childId));
  }
  if (body.action === "answer") {
    const result = answerBedtimeItem(childId, String(body.itemId || ""), String(body.answer || ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}
