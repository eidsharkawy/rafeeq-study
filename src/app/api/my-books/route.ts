import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getBookSelection, setBookSelected } from "@/lib/book-selection";

/** «اختيار كتبي»: the active student's books grouped by subject + selection. */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json({
    childId: access.childId,
    groups: getBookSelection(access.childId!),
  });
}

/** Toggle one checkbox; saved instantly for this student only. */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as {
    kind?: string;
    id?: string;
    selected?: boolean;
  };
  const kind = body.kind === "pdf" ? "pdf" : body.kind === "subject" ? "subject" : null;
  if (!kind || !body.id || typeof body.selected !== "boolean") {
    return NextResponse.json({ error: "اختيار غير صالح" }, { status: 400 });
  }
  const ok = setBookSelected(access.childId!, kind, body.id, body.selected);
  if (!ok) {
    return NextResponse.json({ error: "الكتاب ده مش من كتبك" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, kind, id: body.id, selected: body.selected });
}
