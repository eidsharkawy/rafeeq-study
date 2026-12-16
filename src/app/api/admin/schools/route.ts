import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import {
  createSchool,
  listEligibleCoordinatorsForAdmin,
  listSchoolsForAdmin,
  teacherClassesEnabled,
} from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

function errorStatus(code?: string): number {
  if (code === "forbidden" || code === "flag_off") return 403;
  if (code === "conflict") return 409;
  if (code === "not_found") return 404;
  return 400;
}

/**
 * Owner only: list all schools (with coordinator, approved members, pending requests)
 * and Abu-Hazem-approved teachers who currently have no active/pending school membership.
 */
export async function GET() {
  const { error } = await requireOwnerSession();
  if (error) return error;
  return NextResponse.json({
    flag_enabled: teacherClassesEnabled(),
    schools: listSchoolsForAdmin(),
    eligible_coordinators: listEligibleCoordinatorsForAdmin(),
  });
}

/**
 * Owner only: create a school and appoint an eligible approved teacher as its coordinator.
 * Enforces one-school-per-teacher (409 if coordinator already has pending/approved membership).
 */
export async function POST(request: Request) {
  const { parent: owner, error } = await requireOwnerSession();
  if (error || !owner) return error!;
  const body = (await request.json().catch(() => ({}))) as {
    name?: unknown;
    coordinator_id?: unknown;
  };
  const result = createSchool(owner, {
    name: String(body.name || ""),
    coordinatorId: String(body.coordinator_id || ""),
  });
  if ("error" in result) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
  }
  return NextResponse.json(result, { status: 201 });
}
