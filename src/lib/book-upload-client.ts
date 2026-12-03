"use client";

/** Upload a PDF as a raw body with progress (fetch has no upload progress). */
export function uploadBookPdf(
  file: File,
  opts: { title: string; offset?: number; childId?: string },
  onProgress: (pct: number) => void
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const q = new URLSearchParams({ title: opts.title, offset: String(opts.offset || 0) });
    if (opts.childId) q.set("childId", opts.childId);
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
