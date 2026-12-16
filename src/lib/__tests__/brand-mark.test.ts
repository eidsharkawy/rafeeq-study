import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function readPngSize(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // PNG signature + IHDR chunk width/height at offsets 16..24 (big-endian)
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe("Rafiq face brand mark and icons", () => {
  it("provides the cropped Rafiq brand face asset on disk", () => {
    const facePath = path.join(ROOT, "assets", "rafiq-brand-face.webp");
    expect(fs.existsSync(facePath)).toBe(true);
    expect(fs.statSync(facePath).size).toBeGreaterThan(2_000);
  });

  it("provides all PWA/favicon PNG icons at their declared sizes", () => {
    const manifestPath = path.join(ROOT, "public", "manifest.webmanifest");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      icons: Array<{ src: string; sizes: string }>;
    };

    const expected: Array<[string, number, number]> = [
      ["public/icons/favicon-32.png", 32, 32],
      ["public/icons/apple-touch-icon.png", 180, 180],
      ["public/icons/icon-192.png", 192, 192],
      ["public/icons/icon-512.png", 512, 512],
      ["public/icons/icon-maskable-512.png", 512, 512],
      ["store-assets-retro/icon-512.png", 512, 512],
    ];

    for (const [rel, w, h] of expected) {
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `${rel} should exist`).toBe(true);
      expect(readPngSize(full), `${rel} dimensions`).toEqual({ width: w, height: h });
    }

    for (const icon of manifest.icons) {
      const rel = icon.src.replace(/^\//, "");
      const full = path.join(ROOT, "public", rel);
      expect(fs.existsSync(full), `manifest icon ${icon.src}`).toBe(true);
    }
  });
});
