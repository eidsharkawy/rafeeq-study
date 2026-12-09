import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildOwnerParentId, getParentById } from "@/lib/db";
import { assistantEnabled, assistantLessons, askAssistant } from "@/lib/next-ten";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json({ enabled: assistantEnabled(access.childId!), lessons: assistantLessons(access.childId!) });
}
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  if (!allowRequest(`assistant:${access.childId}`, 30, 60 * 60 * 1000))
    return NextResponse.json({ error: "استنى شوية وجرب تاني" }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { folderId?: string; question?: string };
  const parentId = getChildOwnerParentId(access.childId!);
  const parent = parentId ? getParentById(parentId) : null;
  if (parent) { const q = reserveAiCall(parent); if (q) return NextResponse.json({ error: q }, { status: 429 }); }
  const result = await askAssistant(access.childId!, String(body.folderId || ""), String(body.question || ""));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
