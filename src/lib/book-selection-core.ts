/** Pure helpers shared by server and client for «اختيار كتبي». */

/** Arabic-insensitive name key so «العلوم» and «العلوم » / «إنجليزي» collide. */
export function normalizeBookName(name: string): string {
  return String(name || "")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
