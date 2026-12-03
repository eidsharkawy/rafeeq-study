import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { resolveChildAccess } from "@/lib/auth";
import { allowRequest, getClientIp } from "@/lib/rate-limit";

const CACHE_MAX_BYTES = 500 * 1024 * 1024;
const CACHE_TARGET_BYTES = 450 * 1024 * 1024;
const CACHE_CHECK_INTERVAL_MS = 10 * 60 * 1000;

declare global {
  var __rafeeqTtsCacheCheck: { lastAt: number; writes: number } | undefined;
}

/** Keep the audio cache under CACHE_MAX_BYTES by evicting least-recently-used files. */
function enforceCacheCap(dir: string) {
  const state = (globalThis.__rafeeqTtsCacheCheck ||= { lastAt: 0, writes: 0 });
  state.writes += 1;
  const now = Date.now();
  if (now - state.lastAt < CACHE_CHECK_INTERVAL_MS && state.writes < 200) return;
  state.lastAt = now;
  state.writes = 0;
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".mp3"))
      .map((f) => {
        const full = path.join(dir, f);
        const st = fs.statSync(full);
        return { full, size: st.size, mtime: st.mtimeMs };
      });
    let total = files.reduce((acc, f) => acc + f.size, 0);
    if (total <= CACHE_MAX_BYTES) return;
    files.sort((a, b) => a.mtime - b.mtime);
    for (const f of files) {
      if (total <= CACHE_TARGET_BYTES) break;
      try {
        fs.unlinkSync(f.full);
        total -= f.size;
      } catch {
        // ignore
      }
    }
  } catch {
    // non-fatal
  }
}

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
  const access = await resolveChildAccess(request);
  if (!access.isParent && !access.isStudent) {
    return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });
  }
  const who = access.parentId || access.childId || "anon";
  if (
    !allowRequest(`tts:ip:${getClientIp(request)}`, 240, 60 * 1000) ||
    !allowRequest(`tts:user:${who}`, 240, 60 * 1000)
  ) {
    return NextResponse.json({ error: "طلبات كثيرة، انتظر قليلاً" }, { status: 429 });
  }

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
    const nowDate = new Date();
    fs.utimes(cachePath, nowDate, nowDate, () => {});
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=31536000, immutable",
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
    enforceCacheCap(path.dirname(cachePath));
  } catch {
    // Non-fatal if cache write fails
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
