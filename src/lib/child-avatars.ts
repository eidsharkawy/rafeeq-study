/**
 * Child avatar registry — keeps every legacy stored value (including "🦁")
 * valid and maps it to a cohesive Rafiq-world illustrated badge so no child
 * loses their chosen avatar and no raw mismatched OS emoji leaks into UI chrome.
 */

export type ChildAvatarKind =
  | "lion"
  | "rafiq"
  | "rafiqa"
  | "fox"
  | "panda"
  | "butterfly"
  | "rocket"
  | "star"
  | "dolphin"
  | "owl";

export interface ChildAvatarOption {
  /** Stored value in `children.avatar` (preserved for backward compatibility). */
  value: string;
  kind: ChildAvatarKind;
  label: string;
  bg: string;
  ring: string;
}

export const CHILD_AVATAR_OPTIONS: readonly ChildAvatarOption[] = [
  { value: "🦁", kind: "lion", label: "الأسد الشجاع", bg: "#FAF0DC", ring: "#C44A20" },
  { value: "rafiq", kind: "rafiq", label: "رفيق", bg: "#FAF6EE", ring: "#C44A20" },
  { value: "rafiqa", kind: "rafiqa", label: "رفيقة", bg: "#FAF6EE", ring: "#146B5E" },
  { value: "🦊", kind: "fox", label: "الثعلب الذكي", bg: "#FCECE4", ring: "#C44A20" },
  { value: "🐼", kind: "panda", label: "الباندا الهادئ", bg: "#E7F2EE", ring: "#146B5E" },
  { value: "🦋", kind: "butterfly", label: "الفراشة", bg: "#F4ECF8", ring: "#7A4FB5" },
  { value: "🚀", kind: "rocket", label: "رائد الفضاء", bg: "#E8F0F8", ring: "#2457A7" },
  { value: "🌟", kind: "star", label: "النجم الساطع", bg: "#FDF3D7", ring: "#9A6B16" },
  { value: "🐬", kind: "dolphin", label: "الدولفين", bg: "#E4F3EE", ring: "#146B5E" },
  { value: "🦉", kind: "owl", label: "البومة الحكيمة", bg: "#F2EADB", ring: "#8E3414" },
];

const BY_VALUE = new Map<string, ChildAvatarOption>(
  CHILD_AVATAR_OPTIONS.map((o) => [o.value, o])
);

export function resolveChildAvatar(raw: string | null | undefined): ChildAvatarOption {
  const key = (raw || "").trim();
  if (!key) return CHILD_AVATAR_OPTIONS[0];
  const exact = BY_VALUE.get(key);
  if (exact) return exact;
  if (key.toLowerCase() === "lion") return CHILD_AVATAR_OPTIONS[0];
  return CHILD_AVATAR_OPTIONS[0];
}

export function isKnownChildAvatar(raw: string | null | undefined): boolean {
  const key = (raw || "").trim();
  return BY_VALUE.has(key) || key.toLowerCase() === "lion";
}
