import { NextResponse } from "next/server";
import {
  getActiveChildId,
  requireParentOwnsChild,
  requireParentSession,
} from "@/lib/auth";
import type { SummaryKind } from "@/lib/lesson-summary-core";
import {
  listEligibleSummaryLessons,
  queueFolderSummaries,
  summarizeBulkStatus,
} from "@/lib/summary-queue";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  const { searchParams } = new URL(request.url);
  const requestedChildId = (searchParams.get("childId") || "").trim();
  const childId = requestedChildId || (await getActiveChildId(request));
  if (!childId) {
    return NextResponse.json({ error: "لا يوجد طفل محدد" }, { status: 400 });
  }

  const owned = await requireParentOwnsChild(childId);
  if (owned.error) return owned.error;

  const lessons = listEligibleSummaryLessons({ childId });
  return NextResponse.json(summarizeBulkStatus(lessons));
}

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  let body: { childId?: string; kinds?: SummaryKind[] } = {};
  try {
    body = (await request.json()) as { childId?: string; kinds?: SummaryKind[] };
  } catch {
    body = {};
  }

  const childId = (body.childId || "").trim() || (await getActiveChildId(request));
  if (!childId) {
    return NextResponse.json({ error: "لا يوجد طفل محدد" }, { status: 400 });
  }

  const owned = await requireParentOwnsChild(childId);
  if (owned.error) return owned.error;

  const allowedKinds =
    Array.isArray(body.kinds) && body.kinds.length > 0 ? new Set(body.kinds) : null;

  const lessons = listEligibleSummaryLessons({ childId });
  const missingIds = lessons
    .filter(
      (l) =>
        !l.hasSummary &&
        l.hasEnoughContext &&
        (!allowedKinds || allowedKinds.has(l.kind))
    )
    .map((l) => l.id);

  const { queued, alreadyQueued } = queueFolderSummaries(missingIds, {
    generatedBy: `parent:${parent.id}`,
    parentId: parent.id,
  });

  return NextResponse.json({
    queued,
    alreadyQueued,
    status: summarizeBulkStatus(lessons),
  });
}
