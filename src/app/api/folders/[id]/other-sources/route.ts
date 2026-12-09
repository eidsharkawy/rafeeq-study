import { NextResponse } from "next/server";
import { ensureOtherSourcesUnit } from "@/lib/other-sources";
import { requireMayAddSources } from "@/lib/source-access";

/**
 * Ensure (creating on first use) the standalone «المصادر الأخرى» unit inside
 * the subject that owns this folder, so extra uploads can land there instead
 * of merging into the book's original units.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { error } = await requireMayAddSources(id, request);
  if (error) return error;

  const unit = ensureOtherSourcesUnit(id);
  if (!unit) {
    return NextResponse.json(
      { error: "المصادر الأخرى بتتضاف داخل مادة، اختار مادة أو درس منها الأول." },
      { status: 400 }
    );
  }
  return NextResponse.json({ folder: unit });
}
