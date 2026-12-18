import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { getDb } from "@/lib/db";
import { generateContentWithRetry, GeminiQuotaError } from "@/lib/gemini";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";
import { requireMayAddSources } from "@/lib/source-access";
import { requireFolderAccess } from "@/lib/auth";
import type { Folder } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const OCR_MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

/** Image type from magic bytes (JPEG/PNG/WebP/GIF/HEIC/AVIF), else null. */
export function sniffImageMime(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) return "image/png";
  if (
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP"
  ) return "image/webp";
  if (buf.length >= 6 && buf.toString("ascii", 0, 6).startsWith("GIF8")) return "image/gif";
  if (buf.length >= 12 && buf.toString("ascii", 4, 8) === "ftyp") {
    const brand = buf.toString("ascii", 8, 12);
    if (["heic", "heix", "hevc", "mif1", "msf1"].includes(brand)) return "image/heic";
    if (brand === "avif" || brand === "avis") return "image/avif";
  }
  return null;
}

interface ScanResult {
  pages: Array<{ page_number: number; text: string }>;
  code: string;
  confidence: number;
  reason: string;
}

/** Folder label "subject › unit › lesson" for the candidate list. */
function labelOf(f: Folder, byId: Map<string, Folder>): string {
  const names: string[] = [];
  let cur: Folder | undefined = f;
  for (let i = 0; cur && i < 6; i++) {
    if (cur.kind === "grade") break;
    names.unshift(cur.name);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return names.join(" › ");
}

/**
 * Camera page upload, step 1: OCR the photographed book pages (cheap flash vision model) and suggest the
 * subject/unit they belong to among the folders the student can add to. Nothing is saved here; the student
 * confirms or changes the folder and the text is then saved through POST /api/sources (shared grade library).
 */
export async function POST(request: Request) {
  try {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ error: "ارفع صور الصفحات" }, { status: 400 });
    }
    let candidateIds: string[] = [];
    try {
      candidateIds = (JSON.parse(String(form.get("candidates") || "[]")) as unknown[]).map(String).slice(0, 400);
    } catch {
      candidateIds = [];
    }
    if (candidateIds.length === 0) {
      return NextResponse.json({ error: "مفيش مواد أو دروس تقدر تضيف ليها" }, { status: 400 });
    }
    const gate = await requireMayAddSources(candidateIds[0], request);
    if (gate.error || !gate.parent) return gate.error!;

    const db = getDb();
    const folders: Folder[] = [];
    for (const id of candidateIds) {
      const f = db.prepare("SELECT * FROM folders WHERE id = ?").get(id) as unknown as Folder | undefined;
      if (!f) continue;
      if (id !== candidateIds[0]) {
        const acc = await requireFolderAccess(id, request);
        if (acc.error) continue;
      }
      folders.push(f);
    }
    if (folders.length === 0) return NextResponse.json({ error: "المجلدات مش موجودة" }, { status: 404 });

    const files = form.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
    if (files.length === 0) return NextResponse.json({ error: "صوّر صفحة واحدة على الأقل" }, { status: 400 });
    if (files.length > MAX_IMAGES) {
      return NextResponse.json({ error: `أقصى عدد ${MAX_IMAGES} صفحات في المرة` }, { status: 400 });
    }
    for (const f of files) {
      if (!f.type.startsWith("image/")) return NextResponse.json({ error: "لازم تكون صور" }, { status: 400 });
      if (f.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "صورة كبيرة قوي، صوّرها تاني" }, { status: 400 });
    }
    // Verify the actual bytes, not just the declared MIME (Wonder audit
    // round 3): sniff the image signature and send the sniffed type to
    // Gemini. Unknown signatures are rejected.
    const sniffed: Array<{ buf: Buffer; mime: string }> = [];
    for (const f of files) {
      const buf = Buffer.from(await f.arrayBuffer());
      const mime = sniffImageMime(buf);
      if (!mime) return NextResponse.json({ error: "فيه ملف مش صورة حقيقية" }, { status: 400 });
      sniffed.push({ buf, mime });
    }

    if (!allowRequest(`camera:${gate.parent.id}`, 30, 60 * 60 * 1000)) {
      return NextResponse.json({ error: "صوّرت صفحات كتير في وقت قصير. استنى شوية وجرّب تاني." }, { status: 429 });
    }
    const quotaErr = reserveAiCall(gate.parent);
    if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });

    const byId = new Map<string, Folder>();
    for (const f of db.prepare("SELECT * FROM folders WHERE child_id = ?").all(String(folders[0].child_id || "")) as unknown as Folder[]) byId.set(f.id, f);
    for (const f of folders) byId.set(f.id, f);
    const codes = folders.map((f, i) => ({ code: `C${i + 1}`, f, label: labelOf(f, byId) }));
    const gradeLevel = folders[0].grade_level || "";

    let result: ScanResult;
    if (["ok", "1", "true"].includes((process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase())) {
      result = {
        pages: files.map((_, i) => ({ page_number: 20 + i, text: `نص تجريبي للصفحة ${20 + i}: فيليب الثاني المقدوني وحّد معظم المدن اليونانية.` })),
        code: codes[Math.min(1, codes.length - 1)].code,
        confidence: 0.8,
        reason: "اختبار",
      };
    } else {
      const parts: Array<Record<string, unknown>> = [];
      for (const s of sniffed) {
        parts.push({ inlineData: { mimeType: s.mime, data: s.buf.toString("base64") } });
      }
      parts.push({
        text: `دي صور صفحات من كتاب مدرسي (${gradeLevel}). لكل صورة بالترتيب:
- page_number: رقم الصفحة المطبوع على الصفحة (0 لو مش ظاهر).
- text: انسخ نص الصفحة كما هو بالضبط وبنفس اللغة (عناوين وفقرات وتعريفات وأسئلة وجداول كسطور). لا تلخص ولا تضف شيئاً. تجاهل الزخارف وأرقام الهوامش.
بعد كده اختار من القائمة دي المادة/الوحدة/الدرس اللي الصفحات دي تبعه (code)، ونسبة ثقتك من 0 لـ 1 (confidence)، وسبب قصير جداً (reason). لو مفيش حاجة مناسبة اكتب NONE.
${codes.map((c) => `${c.code}: ${c.label}`).join("\n")}`,
      });
      const { text } = await generateContentWithRetry(
        OCR_MODELS[0],
        {
          contents: [{ role: "user", parts }],
          config: {
            temperature: 0.1,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                pages: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: { page_number: { type: Type.INTEGER }, text: { type: Type.STRING } },
                    required: ["page_number", "text"],
                  },
                },
                code: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                reason: { type: Type.STRING },
              },
              required: ["pages", "code"],
            },
          },
        },
        90000,
        OCR_MODELS
      );
      if (!text) throw new Error("ما قدرناش نقرا الصفحات. صوّرها في نور أحسن وجرّب تاني.");
      result = JSON.parse(text) as ScanResult;
    }

    const pages = (result.pages || [])
      .map((p) => ({ page_number: Math.max(0, Math.round(Number(p.page_number) || 0)), text: String(p.text || "").trim() }))
      .filter((p) => p.text);
    if (pages.length === 0) {
      return NextResponse.json({ error: "ما لقيناش نص في الصور. صوّر الصفحة كاملة وواضحة." }, { status: 422 });
    }
    const hit = codes.find((c) => c.code === String(result.code || "").trim());
    const nums = pages.map((p) => p.page_number).filter((n) => n > 0);
    return NextResponse.json({
      pages,
      page_start: nums.length ? Math.min(...nums) : null,
      page_end: nums.length ? Math.max(...nums) : null,
      suggestion: hit ? { folder_id: hit.f.id, label: hit.label, confidence: Math.max(0, Math.min(1, Number(result.confidence) || 0)), reason: String(result.reason || "").slice(0, 120) } : null,
    });
  } catch (err) {
    const status = err instanceof GeminiQuotaError ? 429 : 500;
    console.error("camera scan", status === 429 ? "quota" : err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: status === 429 ? "رصيد الذكاء الاصطناعي خلص مؤقتاً. جرّب بعد شوية." : "تعذر قراءة الصفحات. جرّب تاني." },
      { status }
    );
  }
}
