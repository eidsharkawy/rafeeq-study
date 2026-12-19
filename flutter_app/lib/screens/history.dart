import 'package:flutter/material.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets.dart';

/// فلترة «سجلي» عند العميل — نفس منطق صفحة الويب: نطاق (الكل/اليوم/
/// الأسبوع) × نوع (الكل/امتحانات/تحديات/تدريب). قابلة للاختبار لوحدها.
List<Map<String, dynamic>> filterHistoryEntries(
  List<Map<String, dynamic>> entries, {
  required String range,
  required String category,
  required DateTime now,
}) {
  bool inRange(Map<String, dynamic> e) {
    if (range == 'all') return true;
    final at = DateTime.tryParse(e['occurredAt']?.toString() ?? '');
    if (at == null) return false;
    final local = at.toLocal();
    if (range == 'today') {
      return local.year == now.year &&
          local.month == now.month &&
          local.day == now.day;
    }
    // week: آخر ٧ أيام
    return local.isAfter(now.subtract(const Duration(days: 7)));
  }

  return entries
      .where((e) =>
          inRange(e) &&
          (category == 'all' || e['category']?.toString() == category))
      .toList();
}

const Map<String, ({String label, IconData icon, Color color})>
    _categoryMeta = {
  'exam': (
    label: 'امتحانات',
    icon: Icons.assignment_rounded,
    color: RafiqTokens.cobalt
  ),
  'challenge': (
    label: 'تحديات',
    icon: Icons.emoji_events_rounded,
    color: RafiqTokens.marigold
  ),
  'training': (
    label: 'تدريب ونشاط',
    icon: Icons.fitness_center_rounded,
    color: RafiqTokens.teal
  ),
};

/// صفحة «سجلي»: تاريخ نشاط الطالب مصنّفًا (امتحانات/تحديات/تدريب)
/// مع ملخص اليوم والأسبوع — البيانات من `/api/student-history`.
class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key, required this.api});

  final Api api;

  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  late Future<Map<String, dynamic>> _future;
  String _range = 'all';
  String _category = 'all';

  @override
  void initState() {
    super.initState();
    _future = widget.api.studentHistory();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('سجلي')),
      body: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: const [
                SkeletonCard(),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
              ],
            );
          }
          if (snap.hasError) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل سجلك',
              actionLabel: 'إعادة المحاولة',
              onAction: () =>
                  setState(() => _future = widget.api.studentHistory()),
            );
          }
          final data = snap.data!;
          final summary = data['summary'] is Map
              ? Map<String, dynamic>.from(data['summary'] as Map)
              : <String, dynamic>{};
          final entries = (data['entries'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          final shown = filterHistoryEntries(
            entries,
            range: _range,
            category: _category,
            now: DateTime.now(),
          );
          return ListView(
            padding: const EdgeInsets.all(RafiqTokens.s5),
            children: [
              _summaryCard(context, summary),
              const SizedBox(height: RafiqTokens.s4),
              _filterRow(context),
              const SizedBox(height: RafiqTokens.s3),
              if (shown.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: RafiqTokens.s8),
                  child: EmptyState(
                    icon: Icons.history_rounded,
                    title: 'مفيش نشاط هنا لسه',
                    subtitle: 'ذاكر أي درس وهيتسجل هنا على طول',
                  ),
                )
              else
                for (final e in shown) _entryTile(context, e),
              const SizedBox(height: RafiqTokens.s8),
            ],
          );
        },
      ),
    );
  }

  Widget _summaryCard(BuildContext context, Map<String, dynamic> s) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    Widget cell(String value, String label, IconData icon, Color color) =>
        Column(
          children: [
            Icon(icon, color: color, size: 24),
            const SizedBox(height: RafiqTokens.s1),
            Text(value, style: theme.textTheme.titleMedium),
            Text(label,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurface.withOpacity(0.6),
                ),
                textAlign: TextAlign.center),
          ],
        );
    return Container(
      padding: const EdgeInsets.symmetric(vertical: RafiqTokens.s4),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          cell('${(s['todayActivities'] as num?)?.toInt() ?? 0}',
              'نشاط النهارده', Icons.today_rounded, RafiqTokens.terracotta),
          cell('${(s['todayXp'] as num?)?.toInt() ?? 0}', 'XP النهارده',
              Icons.bolt_rounded, RafiqTokens.marigold),
          cell('${(s['weekActivities'] as num?)?.toInt() ?? 0}',
              'نشاط الأسبوع', Icons.date_range_rounded, RafiqTokens.cobalt),
          cell('${(s['weekXp'] as num?)?.toInt() ?? 0}', 'XP الأسبوع',
              Icons.star_rounded, RafiqTokens.teal),
        ],
      ),
    );
  }

  Widget _filterRow(BuildContext context) {
    Widget chip(String value, String label, bool isRange) {
      final selected = isRange ? _range == value : _category == value;
      return Padding(
        padding: const EdgeInsetsDirectional.only(end: RafiqTokens.s2),
        child: ChoiceChip(
          label: Text(label),
          selected: selected,
          onSelected: (_) => setState(() {
            if (isRange) {
              _range = value;
            } else {
              _category = value;
            }
          }),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            chip('all', 'كل الوقت', true),
            chip('today', 'النهارده', true),
            chip('week', 'آخر ٧ أيام', true),
          ]),
        ),
        const SizedBox(height: RafiqTokens.s2),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            chip('all', 'كل الأنواع', false),
            chip('exam', 'امتحانات', false),
            chip('challenge', 'تحديات', false),
            chip('training', 'تدريب ونشاط', false),
          ]),
        ),
      ],
    );
  }

  Widget _entryTile(BuildContext context, Map<String, dynamic> e) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final meta = _categoryMeta[e['category']?.toString()] ??
        _categoryMeta['training']!;
    final at = DateTime.tryParse(e['occurredAt']?.toString() ?? '');
    final when = at == null
        ? ''
        : '${at.toLocal().day}/${at.toLocal().month} '
            '${at.toLocal().hour.toString().padLeft(2, '0')}:${at.toLocal().minute.toString().padLeft(2, '0')}';
    final bits = <String>[
      if (e['score'] != null && e['total'] != null)
        'النتيجة ${e['score']}/${e['total']}',
      if (e['points'] != null) '${e['points']} نقطة',
      if (e['xp'] != null) '+${e['xp']} XP',
      if (e['stars'] != null) '${e['stars']} نجمة',
    ];
    return Container(
      margin: const EdgeInsets.only(bottom: RafiqTokens.s2),
      padding: const EdgeInsets.all(RafiqTokens.s3),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          CircleAvatar(
            backgroundColor: meta.color.withOpacity(0.14),
            child: Icon(meta.icon, color: meta.color, size: 20),
          ),
          const SizedBox(width: RafiqTokens.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(e['title']?.toString() ?? '',
                    style: theme.textTheme.titleSmall),
                if ((e['subject']?.toString() ?? '').isNotEmpty ||
                    (e['detail']?.toString() ?? '').isNotEmpty)
                  Text(
                    [e['subject'], e['detail']]
                        .where((x) => (x?.toString() ?? '').isNotEmpty)
                        .join(' — '),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurface.withOpacity(0.6),
                    ),
                  ),
                if (bits.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Text(
                      bits.join(' • '),
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: RafiqTokens.teal,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          Text(when,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurface.withOpacity(0.5),
                fontSize: 11,
              )),
        ],
      ),
    );
  }
}
