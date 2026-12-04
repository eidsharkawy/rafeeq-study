"use client";

/** Upload a PDF as a raw body with progress (fetch has no upload progress). */
export function uploadBookPdf(
  file: File,
  opts: { title: string; offset?: number; childId?: string; subject?: string; folderId?: string; hash?: string; name?: string },
  onProgress: (pct: number) => void
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const q = new URLSearchParams({ title: opts.title, offset: String(opts.offset || 0) });
    if (opts.childId) q.set("childId", opts.childId);
    if (opts.subject) q.set("subject", opts.subject);
    if (opts.folderId) q.set("folderId", opts.folderId);
    if (opts.hash) q.set("hash", opts.hash);
    if (opts.name) q.set("name", opts.name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/books?${q.toString()}`);
    xhr.setRequestHeader("Content-Type", "application/pdf");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let err = "";
      try {
        err = JSON.parse(xhr.responseText || "{}").error || "";
      } catch {
        err = "";
      }
      resolve(xhr.status >= 200 && xhr.status < 300 ? { ok: true } : { ok: false, error: err || "معرفناش نرفع الكتاب" });
    };
    xhr.onerror = () => resolve({ ok: false, error: "في مشكلة في النت، جرّب تاني" });
    xhr.send(file);
  });
}

export const MAX_BOOK_MB = 120;

async function sha256Hex(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) return "";
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const kept = new WeakMap<File, Promise<void>>();

/**
 * Keep the original PDF of an imported source in the grade library (so homework can pick pages without re-uploading).
 * Fire-and-forget: never throws, skips when the exact file is already in the library.
 */
export function keepOriginalPdf(file: File | null | undefined, folderId: string): Promise<void> {
  if (!file || !folderId || file.size > MAX_BOOK_MB * 1024 * 1024) return Promise.resolve();
  const prev = kept.get(file);
  if (prev) return prev;
  const job = (async () => {
    try {
      const hash = await sha256Hex(file);
      if (hash) {
        const res = await fetch(`/api/books/check?hash=${hash}&folderId=${encodeURIComponent(folderId)}`, { cache: "no-store" });
        if (res.ok && (await res.json()).exists) return;
      }
      await uploadBookPdf(
        file,
        { title: file.name.replace(/\.pdf$/i, "").slice(0, 120) || "كتاب", folderId, hash, name: file.name },
        () => undefined
      );
    } catch {
      // best effort: the source itself is already saved
    }
  })();
  kept.set(file, job);
  return job;
}
