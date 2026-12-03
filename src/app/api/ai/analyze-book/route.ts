import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { analyzeBookStructure } from "@/lib/gemini";
import { reserveAiCall } from "@/lib/quotas";

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const quotaErr = reserveAiCall(parent);
  if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const totalPages = Number(formData.get("totalPages") || 0);
    const pickedPagesRaw = String(formData.get("pickedPages") || "").trim();

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "ملف الفهرس مطلوب" }, { status: 400 });
    }
    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json(
        { error: "حجم شريحة الفهرس يتجاوز الحد المسموح (20 ميجابايت)" },
        { status: 400 }
      );
    }
    if (!Number.isFinite(totalPages) || totalPages < 1) {
      return NextResponse.json({ error: "عدد صفحات الكتاب غير صالح" }, { status: 400 });
    }

    const pickedPages = pickedPagesRaw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1);

    const arrayBuf = await file.arrayBuffer();
    const result = await analyzeBookStructure({
      file: {
        mimeType: file.type || "application/pdf",
        dataBase64: Buffer.from(arrayBuf).toString("base64"),
        name: file.name,
      },
      totalPages,
      pickedPages: pickedPages.length > 0 ? pickedPages : [1, 2, 3, 4, 5, 6],
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Analyze book error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "تعذر تحليل فهرس الكتاب بالذكاء الاصطناعي",
      },
      { status: 500 }
    );
  }
}
