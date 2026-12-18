import { describe, expect, it } from "vitest";
import { sniffImageMime } from "@/app/api/camera/scan/route";

// Wonder audit round 3: camera uploads are verified by magic bytes,
// not by the client-declared MIME type.
describe("sniffImageMime", () => {
  it("accepts real image signatures", () => {
    expect(sniffImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("image/jpeg");
    expect(
      sniffImageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))
    ).toBe("image/png");
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]);
    expect(sniffImageMime(webp)).toBe("image/webp");
    expect(sniffImageMime(Buffer.from("GIF89a...."))).toBe("image/gif");
    const heic = Buffer.concat([Buffer.alloc(4), Buffer.from("ftyp"), Buffer.from("heic")]);
    expect(sniffImageMime(heic)).toBe("image/heic");
  });

  it("rejects non-images and truncated buffers", () => {
    expect(sniffImageMime(Buffer.from("%PDF-1.7 fake"))).toBeNull();
    expect(sniffImageMime(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(sniffImageMime(Buffer.alloc(0))).toBeNull();
    expect(sniffImageMime(Buffer.from("plain text payload"))).toBeNull();
  });
});
