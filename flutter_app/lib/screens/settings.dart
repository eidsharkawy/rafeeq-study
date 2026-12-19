import 'package:flutter/material.dart';

import '../api.dart';
import '../appearance.dart';
import '../prefs.dart';
import '../theme.dart';
import '../widgets.dart';
import 'history.dart';
import 'my_books.dart';

/// «إعداداتي ومظهر رفيق»: إعدادات العرض مربوطة بـ`/api/display-prefs`
/// فعليًا (ثيم الطالب/الوضع الليلي/حجم الخط/الرفيق/الشخصية/وضع اللعبة)،
/// كتم صوت محلي لكل طالب، بيانات الطالب (النوع/تاريخ الميلاد) ومحرر
/// «شخصيتي في الساحة» عبر `PATCH /api/children/me`، وروابط سجلي
/// واختيار كتبي — زي قسم إعدادات الطالب في الويب.
class StudentSettingsScreen extends StatefulWidget {
  const StudentSettingsScreen({
    super.key,
    required this.api,
    required this.student,
    required this.prefs,
    required this.onStudentChanged,
  });

  final Api api;
  final Map<String, dynamic> student;
  final StudentPrefsController prefs;
  final VoidCallback onStudentChanged;

  @override
  State<StudentSettingsScreen> createState() => _StudentSettingsScreenState();
}

class _StudentSettingsScreenState extends State<StudentSettingsScreen> {
  late Map<String, String> _appearance;
  String? _gender;
  String? _birthDate;
  String _saveNote = '';

  @override
  void initState() {
    super.initState();
    _gender = widget.student['gender']?.toString();
    _birthDate = widget.student['birth_date']?.toString();
    final raw = widget.student['appearance'];
    _appearance = resolveAppearance(
      raw is Map ? Map<String, dynamic>.from(raw) : null,
      _gender,
    );
  }

  void _snack(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _updatePrefs(
    DisplayPrefs next,
    Map<String, dynamic> patch,
  ) async {
    final ok = await widget.prefs.update(next, patch);
    if (!ok) _snack('اتطبق هنا بس تعذر الحفظ على السيرفر — حاول تاني');
  }

  Future<void> _pickAppearance(String key, String id) async {
    final next = {..._appearance, key: id};
    setState(() {
      _appearance = next;
      _saveNote = 'بيتحفظ…';
    });
    try {
      await widget.api.patchMe({'appearance': next});
      if (!mounted) return;
      setState(() => _saveNote = 'اتحفظ ✓');
      widget.onStudentChanged();
    } catch (e) {
      if (!mounted) return;
      setState(() => _saveNote = 'تعذر الحفظ');
      _snack('تعذر حفظ شكلك: $e');
    }
  }

  Future<void> _pickGender(String? gender) async {
    setState(() => _gender = gender);
    try {
      await widget.api.patchMe({'gender': gender});
      // الشخصية الافتراضية (رفيق/رفيقة) بتتحدث مع النوع.
      await widget.prefs.update(
        widget.prefs.prefs
            .copyWith(character: gender == 'girl' ? 'girl' : 'boy'),
        {'character': gender == 'girl' ? 'girl' : 'boy'},
      );
      widget.onStudentChanged();
      _snack('اتحفظ ✓');
    } catch (e) {
      _snack('تعذر الحفظ: $e');
    }
  }

  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final initial = _birthDate != null
        ? DateTime.tryParse(_birthDate!) ?? DateTime(now.year - 10)
        : DateTime(now.year - 10);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(now.year - 25),
      lastDate: now,
    );
    if (picked == null) return;
    final iso =
        '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
    setState(() => _birthDate = iso);
    try {
      await widget.api.patchMe({'birth_date': iso});
      widget.onStudentChanged();
      _snack('اتحفظ ✓');
    } catch (e) {
      _snack('تعذر الحفظ: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('إعداداتي ومظهر رفيق')),
      body: ListenableBuilder(
        listenable: widget.prefs,
        builder: (context, _) {
          final p = widget.prefs.prefs;
          return ListView(
            padding: const EdgeInsets.all(RafiqTokens.s5),
            children: [
              const SectionHeader('مظهر رفيق'),
              _themePicker(context, p),
              const SectionHeader('العرض والصوت'),
              _card(context, [
                _switchRow(
                  context,
                  icon: Icons.dark_mode_rounded,
                  title: 'الوضع الليلي',
                  value: p.theme == 'dark',
                  onChanged: (v) => _updatePrefs(
                    p.copyWith(theme: v ? 'dark' : 'light'),
                    {'theme': v ? 'dark' : 'light'},
                  ),
                ),
                _choiceRow(
                  context,
                  icon: Icons.format_size_rounded,
                  title: 'حجم الخط',
                  options: const [
                    ('normal', 'عادي'),
                    ('large', 'كبير'),
                    ('xlarge', 'كبير جدًا'),
                  ],
                  value: p.fontScale,
                  onPick: (v) => _updatePrefs(
                    p.copyWith(fontScale: v),
                    {'fontScale': v},
                  ),
                ),
                _choiceRow(
                  context,
                  icon: Icons.face_rounded,
                  title: 'الرفيق العائم',
                  options: const [
                    ('full', 'كامل'),
                    ('mini', 'مصغر'),
                    ('hidden', 'مخفي'),
                  ],
                  value: p.companion,
                  onPick: (v) => _updatePrefs(
                    p.copyWith(companion: v),
                    {'companion': v},
                  ),
                ),
                _choiceRow(
                  context,
                  icon: Icons.child_care_rounded,
                  title: 'شخصية الرفيق',
                  options: const [
                    ('boy', 'رفيق'),
                    ('girl', 'رفيقة'),
                  ],
                  value: p.character,
                  onPick: (v) => _updatePrefs(
                    p.copyWith(character: v),
                    {'character': v},
                  ),
                ),
                _switchRow(
                  context,
                  icon: Icons.sports_esports_rounded,
                  title: 'وضع اللعبة (عالم المدرسة)',
                  value: p.gameMode,
                  onChanged: (v) => _updatePrefs(
                    p.copyWith(gameMode: v),
                    {'gameMode': v},
                  ),
                ),
                _switchRow(
                  context,
                  icon: Icons.volume_off_rounded,
                  title: 'كتم الصوت',
                  subtitle: 'بيتحفظ على الجهاز ده بس، زي الويب',
                  value: widget.prefs.soundMuted,
                  onChanged: (v) => widget.prefs.setSoundMuted(v),
                ),
              ]),
              const SectionHeader('بياناتي'),
              _card(context, [
                _choiceRow(
                  context,
                  icon: Icons.wc_rounded,
                  title: 'النوع',
                  options: const [
                    ('boy', 'ولد'),
                    ('girl', 'بنت'),
                  ],
                  value: _gender ?? '',
                  onPick: (v) => _pickGender(v),
                ),
                ListTile(
                  leading: const Icon(Icons.cake_rounded,
                      color: RafiqTokens.cobalt),
                  title: const Text('تاريخ الميلاد'),
                  subtitle: Text(_birthDate ?? 'لسه ما اتحددش'),
                  trailing:
                      const Icon(Icons.edit_calendar_rounded, size: 19),
                  onTap: _pickBirthDate,
                ),
              ]),
              const SectionHeader('شخصيتي في الساحة'),
              Text(
                'اختار شكلك: بشرة وشعر وعيون ونظارة وزي. بيتحفظ على طول، وبيظهر في لعبة الساحة وعند إخواتك.',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: Theme.of(context)
                          .colorScheme
                          .onSurface
                          .withOpacity(0.65),
                    ),
              ),
              const SizedBox(height: RafiqTokens.s3),
              _appearancePreview(context),
              if (_saveNote.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: RafiqTokens.s2),
                  child: Text(_saveNote,
                      style: Theme.of(context).textTheme.bodySmall),
                ),
              for (final field in appearanceFields) ...[
                const SizedBox(height: RafiqTokens.s4),
                Text(field.labelAr,
                    style: Theme.of(context).textTheme.titleSmall),
                const SizedBox(height: RafiqTokens.s2),
                Wrap(
                  spacing: RafiqTokens.s2,
                  runSpacing: RafiqTokens.s2,
                  children: [
                    for (final opt in field.options)
                      ChoiceChip(
                        selected: _appearance[field.key] == opt.id,
                        onSelected: (_) =>
                            _pickAppearance(field.key, opt.id),
                        avatar: CircleAvatar(
                          backgroundColor: opt.color2 == null
                              ? opt.color
                              : opt.color,
                          radius: 9,
                          child: opt.color2 == null
                              ? null
                              : Container(
                                  width: 9,
                                  height: 18,
                                  decoration: BoxDecoration(
                                    color: opt.color2,
                                    borderRadius: const BorderRadius.only(
                                      topRight: Radius.circular(9),
                                      bottomRight: Radius.circular(9),
                                    ),
                                  ),
                                ),
                        ),
                        label: Text(field.swatchOnly ? '' : opt.labelAr),
                        tooltip: opt.labelAr,
                      ),
                  ],
                ),
              ],
              const SectionHeader('روابطي'),
              _card(context, [
                ListTile(
                  leading: const Icon(Icons.history_rounded,
                      color: RafiqTokens.teal),
                  title: const Text('سجلي'),
                  subtitle: const Text('امتحاناتي وتحدياتي وتدريبي ودرجاتي'),
                  trailing:
                      const Icon(Icons.arrow_forward_ios_rounded, size: 15),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => HistoryScreen(api: widget.api),
                    ),
                  ),
                ),
                ListTile(
                  leading: const Icon(Icons.library_books_rounded,
                      color: RafiqTokens.terracotta),
                  title: const Text('اختيار كتبي'),
                  subtitle: const Text('إظهار وإخفاء كتب كل مادة'),
                  trailing:
                      const Icon(Icons.arrow_forward_ios_rounded, size: 15),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => MyBooksScreen(api: widget.api),
                    ),
                  ),
                ),
              ]),
              const SizedBox(height: RafiqTokens.s8),
            ],
          );
        },
      ),
    );
  }

  Widget _themePicker(BuildContext context, DisplayPrefs p) {
    final themes = [
      ('retro', 'ريترو', 'الشكل الكلاسيكي الدافئ'),
      ('cartoon', 'كرتوني', 'ألوان مبهجة وخطوط مرحة'),
      ('anime', 'أنمي', 'عيون لامعة وألوان حالمة'),
    ];
    return Row(
      children: [
        for (final t in themes)
          Expanded(
            child: Padding(
              padding: EdgeInsetsDirectional.only(
                end: t.$1 == 'anime' ? 0 : RafiqTokens.s2,
              ),
              child: InkWell(
                borderRadius: BorderRadius.circular(RafiqTokens.rMd),
                onTap: () => _updatePrefs(
                  p.copyWith(studentTheme: t.$1),
                  {'studentTheme': t.$1},
                ),
                child: Container(
                  padding: const EdgeInsets.all(RafiqTokens.s3),
                  decoration: BoxDecoration(
                    color: studentThemePalette(t.$1).canvasLight,
                    borderRadius: BorderRadius.circular(RafiqTokens.rMd),
                    border: Border.all(
                      color: p.studentTheme == t.$1
                          ? studentThemePalette(t.$1).primary
                          : Colors.black.withOpacity(0.08),
                      width: p.studentTheme == t.$1 ? 2.2 : 1,
                    ),
                  ),
                  child: Column(
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          for (final c in [
                            studentThemePalette(t.$1).primary,
                            studentThemePalette(t.$1).secondary,
                            studentThemePalette(t.$1).tertiary,
                          ])
                            Container(
                              width: 16,
                              height: 16,
                              margin: const EdgeInsets.symmetric(horizontal: 2),
                              decoration: BoxDecoration(
                                color: c,
                                shape: BoxShape.circle,
                                border: Border.all(
                                    color: Colors.black.withOpacity(0.12)),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: RafiqTokens.s2),
                      Text(t.$2,
                          style: Theme.of(context).textTheme.titleSmall),
                      Text(
                        t.$3,
                        style: Theme.of(context)
                            .textTheme
                            .bodySmall
                            ?.copyWith(fontSize: 10.5),
                        textAlign: TextAlign.center,
                      ),
                      if (p.studentTheme == t.$1)
                        const Padding(
                          padding: EdgeInsets.only(top: 4),
                          child: Icon(Icons.check_circle_rounded,
                              size: 17, color: RafiqTokens.success),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _appearancePreview(BuildContext context) {
    final skin = appearanceFields[0]
        .options
        .firstWhere((o) => o.id == _appearance['skinTone'],
            orElse: () => appearanceFields[0].options[0]);
    final outfit = appearanceFields[5]
        .options
        .firstWhere((o) => o.id == _appearance['outfit'],
            orElse: () => appearanceFields[5].options[0]);
    final hair = appearanceFields[2]
        .options
        .firstWhere((o) => o.id == _appearance['hairColor'],
            orElse: () => appearanceFields[2].options[0]);
    return Center(
      child: Container(
        width: 120,
        height: 120,
        decoration: BoxDecoration(
          color: Theme.of(context).brightness == Brightness.dark
              ? RafiqTokens.surface2Dark
              : RafiqTokens.surface2Light,
          borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 54,
              height: 54,
              decoration: BoxDecoration(
                color: skin.color,
                shape: BoxShape.circle,
                border: Border.all(color: hair.color, width: 5),
              ),
              child: Icon(
                _gender == 'girl' ? Icons.face_3_rounded : Icons.face_rounded,
                color: Colors.black54,
                size: 30,
              ),
            ),
            const SizedBox(height: RafiqTokens.s2),
            Container(
              padding:
                  const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(
                color: outfit.color,
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                outfit.labelAr,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _card(BuildContext context, List<Widget> children) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    return Container(
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Column(children: children),
    );
  }

  Widget _switchRow(
    BuildContext context, {
    required IconData icon,
    required String title,
    String? subtitle,
    required bool value,
    required void Function(bool) onChanged,
  }) {
    return SwitchListTile(
      secondary: Icon(icon, color: RafiqTokens.terracotta),
      title: Text(title),
      subtitle: subtitle == null ? null : Text(subtitle),
      value: value,
      onChanged: onChanged,
    );
  }

  Widget _choiceRow(
    BuildContext context, {
    required IconData icon,
    required String title,
    required List<(String, String)> options,
    required String value,
    required void Function(String) onPick,
  }) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        RafiqTokens.s4,
        RafiqTokens.s3,
        RafiqTokens.s4,
        RafiqTokens.s3,
      ),
      child: Row(
        children: [
          Icon(icon, color: RafiqTokens.terracotta),
          const SizedBox(width: RafiqTokens.s3),
          Text(title, style: Theme.of(context).textTheme.titleSmall),
          const Spacer(),
          Wrap(
            spacing: RafiqTokens.s1,
            children: [
              for (final o in options)
                ChoiceChip(
                  label: Text(o.$2),
                  selected: value == o.$1,
                  onSelected: (_) => onPick(o.$1),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
