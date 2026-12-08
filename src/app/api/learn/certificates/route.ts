import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getCertificatesForChild } from "@/lib/certificates";

export const dynamic = "force-dynamic";

/** شهادات الطفل المسجل نفسه بس (أو الطفل المحدد عند ولي الأمر). */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(getCertificatesForChild(access.childId!));
}
