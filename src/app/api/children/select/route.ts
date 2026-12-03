import { NextResponse } from "next/server";
import { attachActiveChildCookie, resolveChildAccess } from "@/lib/auth";
import { getChildById } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const access = await resolveChildAccess(request);
    if (!access.isParent) {
      return NextResponse.json(
        { error: "تبديل ملفات الطلاب متاح لولي الأمر فقط" },
        { status: 403 }
      );
    }

    const body = (await request.json()) as { childId?: string };
    const child = body.childId ? getChildById(body.childId) : null;
    if (!child) {
      return NextResponse.json({ error: "ملف الطفل غير موجود" }, { status: 404 });
    }
    if (child.parent_id !== access.parentId) {
      return NextResponse.json(
        { error: "لا يمكنك التبديل لملف طالب يتبع حساباً آخر" },
        { status: 403 }
      );
    }
    const res = NextResponse.json({ ok: true, child });
    attachActiveChildCookie(res, child.id);
    return res;
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
