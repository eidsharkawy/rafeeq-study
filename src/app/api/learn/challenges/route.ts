import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChallengesHub } from "@/lib/learning";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const hub = getChallengesHub(access.childId!);
  if (!hub) return NextResponse.json({ error: "مش لاقي العيلة" }, { status: 404 });
  return NextResponse.json(hub);
}
