/// الاسم المختصر للمادة — اللي بيظهر عنوانًا رئيسيًا في كروت المواد.
///
/// طلب أبو حازم: الكارت يقول اسم المادة نفسها («العلوم»، «اللغة العربية»،
/// «اللغة الإنجليزية»...) مش اسم الكتاب الطويل، واسم الكتاب/المجلد الفعلي
/// يفضل ظاهرًا سطرًا ثانويًا أصغر تحته.
///
/// قاعدة الاشتقاق (بالترتيب):
/// 1) المصدر الأساسي: حقل `subject_type` القادم من الـAPI، وله labels
///    رسمية مطابقة للي بيستخدمها الباك إند نفسه (SUBJECT_LABELS في
///    gemini.ts): english/arabic/science/social/math.
/// 2) لو `subject_type` غايب أو قيمته `other`: نشتق من اسم المجلد نفسه —
///    كلمات مفتاحية عربية/إنجليزية معروفة للمادة داخل الاسم
///    (مثال: «English Primary 4 First Term» ← اللغة الإنجليزية،
///    و«الامتحان - الدراسات الاجتماعية» ← الدراسات الاجتماعية).
/// 3) آخر ملاذ: أول مقطع من الاسم قبل أي فاصل (— أو - أو : أو |)،
///    مع تجاوز المقطع لو كان اسم سلسلة كتب معروفة ولسه فيه مقطع بعده،
///    لأن اسم السلسلة مش اسم مادة.
library;

/// أسماء سلاسل/كتب خارجية معروفة — مش أسماء مواد، فبتتخطى عند الاشتقاق
/// من أول مقطع في اسم المجلد.
const List<String> _bookSeriesNames = [
  'الامتحان',
  'الأضواء',
  'الاضواء',
  'المعاصر',
  'سلاح التلميذ',
  'قطر الندى',
  'الشاطر',
  'بت باي بت',
  'bit by bit',
  'el-moasser',
  'el moasser',
];

/// labels رسمية لكل subject_type معروف — نفس قيم الباك إند.
const Map<String, String> _subjectTypeLabels = {
  'english': 'اللغة الإنجليزية',
  'arabic': 'اللغة العربية',
  'science': 'العلوم',
  'math': 'الرياضيات',
  'social': 'الدراسات الاجتماعية',
  'religion': 'التربية الدينية',
};

/// كلمات مفتاحية داخل اسم المجلد → اسم المادة، للاشتقاق عند غياب
/// subject_type أو كونه `other`. الترتيب مقصود: الأطول/الأخص أولًا.
const List<(String, String)> _nameKeywords = [
  ('إنجليز', 'اللغة الإنجليزية'),
  ('english', 'اللغة الإنجليزية'),
  ('العربية', 'اللغة العربية'),
  ('عربي', 'اللغة العربية'),
  ('arabic', 'اللغة العربية'),
  ('رياضيات', 'الرياضيات'),
  ('mathematics', 'الرياضيات'),
  ('math', 'الرياضيات'),
  ('دراسات', 'الدراسات الاجتماعية'),
  ('social', 'الدراسات الاجتماعية'),
  ('علوم', 'العلوم'),
  ('science', 'العلوم'),
  ('إسلامية', 'التربية الدينية'),
  ('اسلامية', 'التربية الدينية'),
  ('religion', 'التربية الدينية'),
  ('دين', 'التربية الدينية'),
];

/// الاسم المختصر لمجلد مادة. [folder] خريطة المجلد كما ترجع من الـAPI
/// (فيها `name` و`subject_type`).
String subjectShortName(Map<String, dynamic> folder) {
  final type = folder['subject_type']?.toString().trim().toLowerCase();
  if (type != null && type.isNotEmpty && type != 'other') {
    final label = _subjectTypeLabels[type];
    if (label != null) return label;
  }
  final name = folder['name']?.toString().trim() ?? '';
  if (name.isEmpty) return 'مادة دراسية';
  return deriveSubjectNameFromFolderName(name);
}

/// اشتقاق اسم المادة من اسم مجلد/كتاب فقط (من غير subject_type).
String deriveSubjectNameFromFolderName(String rawName) {
  final name = rawName.trim().replaceAll(RegExp(r'\s+'), ' ');
  if (name.isEmpty) return 'مادة دراسية';
  final lower = name.toLowerCase();
  for (final (keyword, label) in _nameKeywords) {
    if (lower.contains(keyword.toLowerCase())) return label;
  }
  // آخر ملاذ: أول مقطع قبل فاصل، مع تخطي أسماء سلاسل الكتب.
  final segments = name
      .split(RegExp(r'[—–\-:|/]'))
      .map((s) => s.trim())
      .where((s) => s.isNotEmpty)
      .toList();
  if (segments.isEmpty) return name;
  for (final segment in segments) {
    if (!_bookSeriesNames.contains(segment.toLowerCase())) return segment;
  }
  return segments.first;
}

/// سطر الكتاب الثانوي تحت اسم المادة: اسم المجلد الفعلي لو مختلف عن
/// الاسم المختصر، وإلا null (مفيش داعي لتكرار نفس النص مرتين).
String? subjectBookLine(Map<String, dynamic> folder) {
  final name = folder['name']?.toString().trim() ?? '';
  if (name.isEmpty) return null;
  return name == subjectShortName(folder) ? null : name;
}
