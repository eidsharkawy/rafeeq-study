import 'package:flutter/material.dart';

/// كتالوج مظهر الشخصية — نفس ids وأسماء وألوان `child-profile-core.ts`
/// في الويب بالظبط (السيرفر بيرفض أي id برّه الكتالوج ده بـ400).
class AppearanceOption {
  const AppearanceOption(this.id, this.labelAr, this.color, [this.color2]);
  final String id;
  final String labelAr;
  final Color color;
  final Color? color2;
}

class AppearanceField {
  const AppearanceField(this.key, this.labelAr, this.options, this.swatchOnly);
  final String key;
  final String labelAr;
  final List<AppearanceOption> options;
  final bool swatchOnly;
}

Color _hex(String h) =>
    Color(int.parse('FF${h.replaceAll('#', '')}', radix: 16));

final List<AppearanceField> appearanceFields = [
  AppearanceField('skinTone', 'لون البشرة', [
    AppearanceOption('fair', 'فاتحة', _hex('#F6D7B8')),
    AppearanceOption('light', 'قمحية فاتحة', _hex('#EFC39A')),
    AppearanceOption('medium', 'قمحية', _hex('#DDA26F')),
    AppearanceOption('tan', 'سمراء', _hex('#B97A4A')),
    AppearanceOption('deep', 'سمراء غامقة', _hex('#8A5A33')),
  ], true),
  AppearanceField('hairStyle', 'تسريحة الشعر', [
    AppearanceOption('short', 'قصير', _hex('#3B2A20')),
    AppearanceOption('spiky', 'واقف', _hex('#3B2A20')),
    AppearanceOption('curly', 'كيرلي', _hex('#3B2A20')),
    AppearanceOption('long', 'طويل', _hex('#3B2A20')),
    AppearanceOption('ponytail', 'ذيل حصان', _hex('#3B2A20')),
    AppearanceOption('bun', 'كعكة', _hex('#3B2A20')),
  ], false),
  AppearanceField('hairColor', 'لون الشعر', [
    AppearanceOption('black', 'أسود', _hex('#241A14')),
    AppearanceOption('brown', 'بني', _hex('#5A3A22')),
    AppearanceOption('light-brown', 'بني فاتح', _hex('#8A5A33')),
    AppearanceOption('blond', 'أشقر', _hex('#D9A94A')),
    AppearanceOption('red', 'أحمر', _hex('#B44A26')),
    AppearanceOption('blue', 'أزرق مرح', _hex('#2B6CB0')),
    AppearanceOption('purple', 'بنفسجي مرح', _hex('#7A4FB5')),
  ], true),
  AppearanceField('eyes', 'لون العيون', [
    AppearanceOption('brown', 'بنية', _hex('#4A2E1B')),
    AppearanceOption('black', 'سوداء', _hex('#1C1A18')),
    AppearanceOption('hazel', 'عسلية', _hex('#8A6A2F')),
    AppearanceOption('green', 'خضراء', _hex('#2F7D4F')),
    AppearanceOption('blue', 'زرقاء', _hex('#2B6CB0')),
  ], true),
  AppearanceField('glasses', 'النظارة', [
    AppearanceOption('none', 'من غير نظارة', _hex('#E4D9C8')),
    AppearanceOption('round', 'نظارة دائرية', _hex('#333A45')),
    AppearanceOption('square', 'نظارة مربعة', _hex('#7A4FB5')),
    AppearanceOption('sunglasses', 'نظارة شمس', _hex('#1C1A18')),
  ], false),
  AppearanceField('outfit', 'الزي', [
    AppearanceOption('teal', 'أخضر رفيق', _hex('#14806E'), _hex('#263D5C')),
    AppearanceOption('coral', 'مرجاني', _hex('#E86A5A'), _hex('#7A4FB5')),
    AppearanceOption('blue', 'أزرق', _hex('#2B6CB0'), _hex('#263D5C')),
    AppearanceOption('purple', 'بنفسجي', _hex('#7A4FB5'), _hex('#E86A5A')),
    AppearanceOption('pink', 'وردي', _hex('#E88BB0'), _hex('#7A4FB5')),
    AppearanceOption('yellow', 'أصفر الشمس', _hex('#E6A817'), _hex('#14806E')),
    AppearanceOption('red', 'أحمر', _hex('#C93B3B'), _hex('#263D5C')),
    AppearanceOption('green', 'أخضر فاتح', _hex('#4CAF6D'), _hex('#5A3A22')),
  ], false),
];

/// القيم الافتراضية عند غياب اختيار — مطابقة لـresolveAppearance في الويب
/// قدر الإمكان (ولد/بنت بيأثروا على التسريحة الافتراضية بس هنا).
Map<String, String> resolveAppearance(
  Map<String, dynamic>? appearance,
  String? gender,
) {
  final out = gender == 'girl'
      ? <String, String>{
          'skinTone': 'light',
          'hairStyle': 'long',
          'hairColor': 'black',
          'eyes': 'brown',
          'glasses': 'none',
          'outfit': 'coral',
        }
      : <String, String>{
          'skinTone': 'light',
          'hairStyle': 'short',
          'hairColor': 'black',
          'eyes': 'brown',
          'glasses': 'none',
          'outfit': 'teal',
        };
  if (appearance != null) {
    for (final f in appearanceFields) {
      final v = appearance[f.key]?.toString();
      if (v != null && f.options.any((o) => o.id == v)) out[f.key] = v;
    }
  }
  return out;
}
