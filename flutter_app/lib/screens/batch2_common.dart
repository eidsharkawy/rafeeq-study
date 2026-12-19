import 'package:flutter/material.dart';

import '../theme.dart';

/// أدوات واجهة مشتركة لشاشات الدفعة ٢ بنفس روح التصميم (حدّ حبر + ظل صلب).
class B2Card extends StatelessWidget {
  const B2Card({super.key, required this.child, this.padding});
  final Widget child;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: padding ?? const EdgeInsets.all(RafiqTokens.s4),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        border: RafiqTokens.inkBorder(dark),
        boxShadow: RafiqTokens.cardShadow(dark),
      ),
      child: child,
    );
  }
}

class B2Loading extends StatelessWidget {
  const B2Loading({super.key});
  @override
  Widget build(BuildContext context) =>
      const Center(child: CircularProgressIndicator());
}

class B2Error extends StatelessWidget {
  const B2Error({super.key, required this.message, this.onRetry});
  final String message;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(RafiqTokens.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.wifi_off_rounded, size: 44),
            const SizedBox(height: RafiqTokens.s3),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: RafiqTokens.s4),
              FilledButton(onPressed: onRetry, child: const Text('جرّب تاني')),
            ],
          ],
        ),
      ),
    );
  }
}

/// سؤال اختيار من متعدد: اختيار واحد بيقفل السؤال زي الويب بالظبط
/// (الإجابة بتتثبت وبتتبعت check للسيرفر من الشاشة المستضيفة).
class B2Question extends StatelessWidget {
  const B2Question({
    super.key,
    required this.prompt,
    required this.options,
    required this.value,
    required this.onPick,
    this.tag,
  });
  final String prompt;
  final List<String> options;
  final String value;
  final ValueChanged<String>? onPick;
  final String? tag;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final locked = value.isNotEmpty;
    return B2Card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (tag != null && tag!.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: RafiqTokens.s2),
              child: Chip(label: Text(tag!)),
            ),
          Text(prompt, style: theme.textTheme.titleMedium),
          const SizedBox(height: RafiqTokens.s3),
          for (final opt in options)
            Padding(
              padding: const EdgeInsets.only(bottom: RafiqTokens.s2),
              child: SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: locked || onPick == null ? null : () => onPick!(opt),
                  style: OutlinedButton.styleFrom(
                    alignment: AlignmentDirectional.centerStart,
                    padding: const EdgeInsets.all(RafiqTokens.s3),
                    side: BorderSide(
                      color: value == opt
                          ? RafiqTokens.plum
                          : theme.colorScheme.outline,
                      width: value == opt ? 2.5 : 1.5,
                    ),
                    backgroundColor: value == opt
                        ? RafiqTokens.plum.withOpacity(0.10)
                        : null,
                  ),
                  child: Text(opt),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// شريط تقدّم وحدات (صح/الكل + نسبة) زي تقارير الويب.
class B2UnitBars extends StatelessWidget {
  const B2UnitBars({super.key, required this.units});
  final List<Map<String, dynamic>> units;
  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (final u in units)
          Padding(
            padding: const EdgeInsets.only(bottom: RafiqTokens.s3),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(child: Text(u['name']?.toString() ?? '')),
                    Text(
                        '${(u['correct'] as num?)?.toInt() ?? 0}/${(u['total'] as num?)?.toInt() ?? 0} • ${(u['pct'] as num?)?.toInt() ?? 0}%'),
                  ],
                ),
                const SizedBox(height: RafiqTokens.s1),
                LinearProgressIndicator(
                  value: (((u['pct'] as num?)?.toDouble() ?? 0) / 100)
                      .clamp(0, 1),
                  minHeight: 10,
                  borderRadius: BorderRadius.circular(99),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

Map<String, dynamic> asMap(dynamic v) =>
    v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

List<Map<String, dynamic>> asMapList(dynamic v) => v is List
    ? v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
    : <Map<String, dynamic>>[];

List<String> asStrList(dynamic v) =>
    v is List ? v.map((e) => e.toString()).toList() : <String>[];

int asInt(dynamic v) => (v as num?)?.toInt() ?? int.tryParse('${v ?? ''}') ?? 0;
