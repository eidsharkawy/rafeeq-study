import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { getAllParentsWithStats } from "@/lib/db";

export async function GET() {
  const { error } = await requireOwnerSession();
  if (error) return error;

  const parents = getAllParentsWithStats();
  return NextResponse.json({ parents });
}
