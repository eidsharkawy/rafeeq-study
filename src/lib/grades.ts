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
