import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { kgFlagSource, setKgForEveryone } from "@/lib/kg";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireOwnerSession();
  if (error) return error;
  return NextResponse.json({ flag: kgFlagSource() });
}

/** Owner only: switch KG interactive content on (or back off) for every parent & KG child. */
export async function POST(request: Request) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { everyone?: boolean };
  if (typeof body.everyone !== "boolean") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  setKgForEveryone(body.everyone);
  return NextResponse.json({ flag: kgFlagSource() });
}
