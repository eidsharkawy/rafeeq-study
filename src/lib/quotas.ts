import type { ParentAccount } from "./types";
import { consumeAiCall, getParentMediaBytes } from "./db";

const MB = 1024 * 1024;

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function getAiDailyLimit(): number {
  return envInt("AI_DAILY_LIMIT", 50);
}

export function getMediaQuotaBytes(parent: Pick<ParentAccount, "role">): number {
  return parent.role === "owner"
    ? envInt("OWNER_MEDIA_QUOTA_MB", 5120) * MB
    : envInt("MEDIA_QUOTA_MB", 500) * MB;
}

export function formatMb(bytes: number): string {
  return `${(bytes / MB).toFixed(bytes >= 100 * MB ? 0 : 1)} ميجابايت`;
}

/** Reserve one AI call for a parent (owner exempt). Returns an Arabic error message when blocked. */
export function reserveAiCall(parent: Pick<ParentAccount, "id" | "role">): string | null {
  if (parent.role === "owner") return null;
  const limit = getAiDailyLimit();
  const res = consumeAiCall(parent.id, limit);
  if (!res.ok) {
    return `وصلت إلى الحد اليومي لطلبات الذكاء الاصطناعي (${limit} طلباً). يتجدد الرصيد غداً، أو تواصل مع مدير النظام.`;
  }
  return null;
}

export function getMediaUsage(parent: Pick<ParentAccount, "id" | "role">) {
  const usedBytes = getParentMediaBytes(parent.id);
  const quotaBytes = getMediaQuotaBytes(parent);
  return { usedBytes, quotaBytes };
}

export function mediaQuotaError(
  parent: Pick<ParentAccount, "id" | "role">,
  incomingBytes: number
): string | null {
  const { usedBytes, quotaBytes } = getMediaUsage(parent);
  if (usedBytes + incomingBytes > quotaBytes) {
    return `المساحة المتاحة لحسابك لا تكفي لهذا الملف. المستخدم ${formatMb(usedBytes)} من ${formatMb(
      quotaBytes
    )}. احذف بعض ملفات الشرح القديمة ثم حاول مرة أخرى.`;
  }
  return null;
}
