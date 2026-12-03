import fs from "node:fs";
import path from "node:path";

export function getMediaDir(): string {
  const dbPath =
    process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "lesson-media");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function saveMediaBuffer(mediaId: string, ext: string, buffer: Buffer): string {
  const safeId = mediaId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const fileName = `${safeId}.${safeExt}`;
  const fullPath = path.join(getMediaDir(), fileName);
  fs.writeFileSync(fullPath, buffer);
  return fileName;
}

export function resolveMediaFilePath(fileName: string): string | null {
  if (!fileName) return null;
  const safeName = path.basename(fileName);
  if (!safeName) return null;
  const fullPath = path.join(getMediaDir(), safeName);
  return fs.existsSync(fullPath) ? fullPath : null;
}

export function deleteMediaFile(fileName: string): void {
  const fullPath = resolveMediaFilePath(fileName);
  if (fullPath) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function ensureWavBuffer(buffer: Buffer, mimeType: string): Buffer {
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF") {
    return buffer;
  }

  // Raw PCM (e.g. audio/L16;codec=pcm;rate=24000) -> wrap in 44-byte RIFF/WAVE header
  const rateMatch = String(mimeType || "").match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = buffer.length;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM)
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, buffer]);
}
