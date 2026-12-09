import { NextResponse } from "next/server";
import { requireFolderAccess } from "@/lib/auth";
import { getLifeExample } from "@/lib/eight-ideas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** شرح بمثال من الحياة من محتوى ملخص الدرس نفسه (مستوى 1، و2 أبسط). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { error } = await requireFolderAccess(id, request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { level?: number };
  const level = body.level === 2 ? 2 : 1;
  const result = await getLifeExample(id, level);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
