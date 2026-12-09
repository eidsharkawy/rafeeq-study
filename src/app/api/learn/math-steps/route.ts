import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildOwnerParentId, getParentById } from "@/lib/db";
import { MATH_SUPPORTED } from "@/lib/next-ten-core";
import { extractMathFromPhoto, mathSolved, solveMath } from "@/lib/next-ten";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
export async function GET() { return NextResponse.json({ supported: MATH_SUPPORTED }); }
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as {
    problem?: string; solved?: boolean; photoBase64?: string; mimeType?: string;
  };
  if (body.solved) return NextResponse.json(mathSolved(access.childId!));
  let problem = String(body.problem || "");
  if (body.photoBase64) {
    if (!allowRequest(`math-photo:${access.childId}`, 15, 60 * 60 * 1000))
      return NextResponse.json({ error: "استنى شوية وجرب تاني" }, { status: 429 });
    if (body.photoBase64.length > 2_800_000)
      return NextResponse.json({ error: "الصورة كبيرة، صغّرها أو اكتب المسألة" }, { status: 413 });
    const parentId = getChildOwnerParentId(access.childId!);
    const parent = parentId ? getParentById(parentId) : null;
    if (parent) { const q = reserveAiCall(parent); if (q) return NextResponse.json({ error: q }, { status: 429 }); }
    const extracted = await extractMathFromPhoto(body.photoBase64, String(body.mimeType || "image/jpeg"));
    if (!extracted.ok) return NextResponse.json({ error: extracted.error }, { status: 422 });
    problem = extracted.problem;
  }
  return NextResponse.json({ problem, result: solveMath(access.childId!, problem) });
}
