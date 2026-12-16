export function shortCoverTitle(title: string, subjectLabel: string): string {
  const clean = title.trim();
  if (!clean) return subjectLabel || "كتاب";
  const lead = clean.split(/[—–\-:(]/)[0]?.trim() || clean;
  if (lead.length <= 22) return lead;
  const words = lead.split(/\s+/).filter(Boolean);
  let acc = "";
  for (const w of words) {
    const next = acc ? `${acc} ${w}` : w;
    if (next.length > 22 && acc) break;
    acc = next;
  }
  return acc || lead.slice(0, 22);
}
