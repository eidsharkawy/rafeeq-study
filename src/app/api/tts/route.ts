import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

function getCacheDir(): string {
  const dbPath =
    process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "audio-cache");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function fetchAudioBuffer(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (contentType && !contentType.includes("audio") && !contentType.includes("octet-stream")) {
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length >= 512 ? buf : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawText = (searchParams.get("text") || searchParams.get("word") || "")
    .replace(/\s+/g, " ")
    .trim();
  const accent: "en-US" | "en-GB" =
    searchParams.get("accent") === "en-GB" ? "en-GB" : "en-US";

  if (!rawText || rawText.length > 180) {
    return NextResponse.json({ error: "Invalid text" }, { status: 400 });
  }

  const hash = crypto
    .createHash("sha256")
    .update(`${accent}:${rawText.toLowerCase()}`)
    .digest("hex")
    .slice(0, 32);
  const cachePath = path.join(getCacheDir(), `${hash}.mp3`);

  if (fs.existsSync(cachePath)) {
    const buf = fs.readFileSync(cachePath);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  const googleUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
    rawText
  )}&tl=${accent}&client=tw-ob`;
  const youdaoUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(
    rawText
  )}&type=${accent === "en-GB" ? 1 : 2}`;

  const buffer = (await fetchAudioBuffer(googleUrl)) || (await fetchAudioBuffer(youdaoUrl));

  if (!buffer) {
    return NextResponse.json({ error: "Audio unavailable" }, { status: 404 });
  }

  try {
    fs.writeFileSync(cachePath, buffer);
  } catch {
    // Non-fatal if cache write fails
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
