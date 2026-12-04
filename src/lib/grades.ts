/** Detect university / college grade labels vs school grades (ابتدائي / إعدادي / ثانوي). */
export function isUniversityGrade(grade: string | null | undefined): boolean {
  const g = String(grade || "").trim();
  if (!g) return false;
  if (/(ابتدائ|إعداد|اعداد|ثانوي|رياض أطفال|رياض الاطفال|\bkg\b|kindergarten|grade\s*\d)/i.test(g)) {
    return false;
  }
  if (
    /(جامع|كلي[ةه]|صيدل|هندس|تمريض|أسنان|اسنان|حقوق|تجارة|تجاره|إعلام|اعلام|زراع|حاسبات|علاج طبيعي|إكلينيك|اكلينيك|بكالوريوس|ماجستير|دكتوراه|university|college|faculty|pharm)/i.test(
      g
    )
  ) {
    return true;
  }
  // "طب" as a standalone college, but not e.g. incidental letters
  if (/(^|[^\p{L}])طب([^\p{L}]|$)/u.test(g)) return true;
  if (/(سنة|السنة)\s*(الأولى|الاولى|الأولي|التانية|الثانية|الثالثة|الرابعة|الخامسة|السادسة|أولى|اولى|أولي|تانية|ثانية|ثالثة|رابعة|خامسة|سادسة)/i.test(g)) {
    return true;
  }
  if (/الفرقة\s*(الأولى|الاولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|أولى|اولى)/i.test(g)) {
    return true;
  }
  return false;
}

/** Primary (ابتدائي) or preparatory (إعدادي) school grades. KG, secondary and university are excluded. */
export function isTimesTablesGrade(grade: string | null | undefined): boolean {
  const g = String(grade || "")
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
  if (!g) return false;
  if (isUniversityGrade(grade)) return false;
  if (/(ثانوي|ثانويه|رياض|\bkg\d*\b|kindergarten|حضانه)/i.test(g)) return false;
  return /(ابتدائ|ابتداءي|اعداد)/.test(g);
}
