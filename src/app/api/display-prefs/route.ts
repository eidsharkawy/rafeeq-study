import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getDisplayPrefs, setDisplayPrefs } from "@/lib/eight-ideas";
import { parseStudentTheme } from "@/lib/student-themes";
import { parseGameMode } from "@/lib/school-world";

export const dynamic = "force-dynamic";

/** الوضع الليلي وحجم الخط ومظهر الطالب — محفوظة لكل طفل على السيرفر. */
export async function GET() {
  const { access, error } = await requireChildAccess();
  if (error) return error;
  return NextResponse.json(getDisplayPrefs(access.childId!));
}

export async function PUT(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const prefs = setDisplayPrefs(access.childId!, {
    theme: body.theme === "dark" || body.theme === "light" ? body.theme : undefined,
    fontScale:
      body.fontScale === "normal" || body.fontScale === "large" || body.fontScale === "xlarge"
        ? body.fontScale
        : undefined,
    companion:
      body.companion === "full" || body.companion === "mini" || body.companion === "hidden"
        ? body.companion
        : undefined,
    character: body.character === "girl" || body.character === "boy" ? body.character : undefined,
    studentTheme:
      "studentTheme" in body && body.studentTheme !== undefined
        ? parseStudentTheme(body.studentTheme)
        : undefined,
    gameMode:
      "gameMode" in body && body.gameMode !== undefined
        ? parseGameMode(body.gameMode)
        : undefined,
  });
  return NextResponse.json(prefs);
}
