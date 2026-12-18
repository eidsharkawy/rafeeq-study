import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { applyParentTermAction, getParentTermsView, type ParentTermAction } from "@/lib/terms-parent";
import { normalizeTerm } from "@/lib/term-core";

/** Parent term management: classification + «بدء الترم الثاني» switch. */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json(getParentTermsView(parent.id));
}

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");
  let input: ParentTermAction;
  switch (action) {
    case "set-folder-term":
      input = { action, folderId: String(body.folderId || ""), term: normalizeTerm(body.term) };
      break;
    case "set-book-term":
      input = { action, bookId: String(body.bookId || ""), term: normalizeTerm(body.term) };
      break;
    case "start-second-term":
    case "revert-term":
      input = {
        action,
        childId: typeof body.childId === "string" ? body.childId : undefined,
        gradeLevel: typeof body.gradeLevel === "string" ? body.gradeLevel : undefined,
      };
      break;
    case "show-first-term":
      input = { action, childId: String(body.childId || ""), show: body.show === true };
      break;
    default:
      return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
  }
  const result = applyParentTermAction(parent.id, input);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, affected: result.affected, ...getParentTermsView(parent.id) });
}
