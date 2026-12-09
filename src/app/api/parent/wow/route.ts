import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { setTutorOverride, setVoiceEnabled, wowParentView } from "@/lib/wow";

export const dynamic = "force-dynamic";

/** Parent side: voice-buddy questions + on/off, mini-tutor plan view/edit. */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json(wowParentView(parent.id));
}

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "voice-set") {
    const r = setVoiceEnabled(parent.id, String(body.childId || ""), body.enabled !== false);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  if (body.action === "tutor-set") {
    const r = setTutorOverride(
      parent.id, String(body.childId || ""), Number(body.minutes || 30),
      String(body.focusSubjectId || ""), String(body.note || "")
    );
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
