import { NextResponse } from "next/server";
import { requireParentSession, resolveChildAccess } from "@/lib/auth";
import { createChild, getAllChildren } from "@/lib/db";

export async function GET(request: Request) {
  const access = await resolveChildAccess(request);

  if (access.isParent && access.parentId) {
    const children = getAllChildren(access.parentId);
    return NextResponse.json({
      children,
      activeChildId: access.childId,
      isParent: true,
      isOwner: access.isOwner,
      studentAuthenticated: false,
      loginRequired: true,
      hasConfiguredStudents: access.hasConfiguredStudents,
    });
  }

  if (access.isStudent && access.childId) {
    const children = getAllChildren().filter((c) => c.id === access.childId);
    return NextResponse.json({
      children,
      activeChildId: access.childId,
      isParent: false,
      isOwner: false,
      studentAuthenticated: true,
      loginRequired: true,
      hasConfiguredStudents: access.hasConfiguredStudents,
    });
  }

  return NextResponse.json({
    children: [],
    activeChildId: null,
    isParent: false,
    isOwner: false,
    studentAuthenticated: false,
    loginRequired: true,
    hasConfiguredStudents: access.hasConfiguredStudents,
  });
}

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  try {
    const body = (await request.json()) as {
      name?: string;
      grade_level?: string;
      avatar?: string;
      color?: string;
      username?: string;
      password?: string;
      createStarterFolders?: boolean;
      gender?: "boy" | "girl" | null;
      birth_date?: string | null;
      appearance?: Record<string, string>;
    };

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "اسم الطفل مطلوب" }, { status: 400 });
    }

    const child = createChild({
      parent_id: parent.id,
      name: body.name,
      grade_level: body.grade_level,
      avatar: body.avatar,
      color: body.color,
      username: body.username,
      password: body.password,
      createStarterFolders: body.createStarterFolders !== false,
      gender: body.gender ?? null,
      birth_date: body.birth_date ?? null,
      appearance: body.appearance,
    });

    return NextResponse.json({ child }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر إضافة ملف الطفل" },
      { status: 400 }
    );
  }
}
