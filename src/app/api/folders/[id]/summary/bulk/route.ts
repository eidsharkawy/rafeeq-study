import { NextResponse } from "next/server";
import { requireParentOwnsFolder } from "@/lib/auth";
import {
  listEligibleSummaryLessons,
  queueFolderSummaries,
  summarizeBulkStatus,
} from "@/lib/summary-queue";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsFolder(id);
  if (error) return error;

  const lessons = listEligibleSummaryLessons({ rootFolderId: id });
  return NextResponse.json(summarizeBulkStatus(lessons));
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { parent, error } = await requireParentOwnsFolder(id);
  if (error || !parent) return error!;

  const lessons = listEligibleSummaryLessons({ rootFolderId: id });
  const missingIds = lessons
    .filter((l) => !l.hasSummary && l.hasEnoughContext)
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
