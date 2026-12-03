import { NextResponse } from "next/server";
import {
  attachActiveChildCookie,
  attachStudentSessionCookie,
  clearActiveChildCookie,
  clearParentSessionCookie,
  clearStudentSessionCookie,
  resolveChildAccess,
} from "@/lib/auth";
import { getChildById, verifyChildCredentials } from "@/lib/db";

export async function GET(request: Request) {
  const access = await resolveChildAccess(request);
  const student =
    access.isStudent && access.childId ? getChildById(access.childId) : null;

  return NextResponse.json({
    studentAuthenticated: access.isStudent,
    parentAuthenticated: access.isParent,
    loginRequired: access.loginRequired,
    hasConfiguredStudents: access.hasConfiguredStudents,
    student,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: "login" | "logout";
      username?: string;
      password?: string;
    };

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true, studentAuthenticated: false });
      clearStudentSessionCookie(res);
      clearActiveChildCookie(res);
      return res;
    }

    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    if (!username || !password) {
      return NextResponse.json(
        { error: "أدخل اسم المستخدم وكلمة المرور" },
        { status: 400 }
      );
    }

    const verified = verifyChildCredentials(username, password);
    if (!verified) {
      return NextResponse.json(
        { error: "اسم المستخدم أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      studentAuthenticated: true,
      student: verified.child,
    });
    attachStudentSessionCookie(res, verified.child.id, verified.passwordVersion);
    attachActiveChildCookie(res, verified.child.id);
    clearParentSessionCookie(res);
    return res;
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
