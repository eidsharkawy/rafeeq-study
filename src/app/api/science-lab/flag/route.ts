import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { scienceLabFlagSource, setScienceLabForEveryone } from "@/lib/science-lab";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireOwnerSession();
  if (error) return error;
  return NextResponse.json({ flag: scienceLabFlagSource() });
}

/** Owner only: switch Science Lab on (or back off) for every parent & child. */
export async function POST(request: Request) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { everyone?: boolean };
  if (typeof body.everyone !== "boolean") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  setScienceLabForEveryone(body.everyone);
  return NextResponse.json({ flag: scienceLabFlagSource() });
}
