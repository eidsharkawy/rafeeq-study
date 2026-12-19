import 'package:flutter/material.dart';

import '../api.dart';
import '../levels.dart';
import '../theme.dart';
import '../widgets.dart';

String fmtScore(num? v) {
  if (v == null) return '0';
  final d = v.toDouble();
  return d == d.roundToDouble() ? d.toInt().toString() : d.toStringAsFixed(1);
}

/// شاشة «تقدمي»: نتيجة الأسبوع /100 (بتسميتها الواضحة، ومصدرها لوحة
/// الشرف — مش gamification)، XP الكلي واليومي، المستوى وتقدمه،
/// الستريك وأفضل ستريك، آخر 7 أيام، الشارات، وخريطة المستويات.
/// [onOpenTarget] بيوجّه لمحطات الخريطة اللي ليها وجهة في التطبيق.
class ProgressScreen extends StatefulWidget {
  const ProgressScreen({super.key, required this.api, this.onOpenTarget});

  final Api api;
  final void Function(String target)? onOpenTarget;

  @override
  State<ProgressScreen> createState() => _ProgressScreenState();
}

class _ProgressScreenState extends State<ProgressScreen> {
  late Future<
      ({
        Map<String, dynamic>? game,
        double? weekScore,
        Map<String, dynamic>? honorRaw
      })> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<
      ({
        Map<String, dynamic>? game,
        double? weekScore,
        Map<String, dynamic>? honorRaw
      })> _load() async {
    final game = await widget.api.gamification();
    double? week;
    Map<String, dynamic>? honorRaw;
    try {
      honorRaw = await widget.api.honor();
      // نتيجة أسبوع الطالب الحالي من صفوف الشرف (نفس خوارزمية اللايف).
      final session = await widget.api.session();
      final myId = session?['id']?.toString();
      for (final row in (honorRaw['children'] as List? ?? [])) {
        if (row is Map && row['child'] is Map) {
          final child = Map<String, dynamic>.from(row['child'] as Map);
          if (child['id']?.toString() == myId) {
            week = (row['weekScore'] as num?)?.toDouble();
          }
        }
      }
    } catch (_) {
      // من غير عيلة/شرف بنعرض باقي التقدم عادي.
    }
    return (game: game, weekScore: week, honorRaw: honorRaw);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('تقدمي وجوايزي')),
      body: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: const [
                Skeleton(height: 150, radius: RafiqTokens.rLg),
                SizedBox(height: RafiqTokens.s4),
                SkeletonCard(),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
              ],
            );
          }
          if (snap.hasError || snap.data?.game == null) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل تقدمك',
              actionLabel: 'إعادة المحاولة',
              onAction: () => setState(() => _future = _load()),
            );
          }
          final g = snap.data!.game!;
          final week = snap.data!.weekScore;
          return ListView(
            padding: const EdgeInsets.all(RafiqTokens.s5),
            children: [
              _weekHero(context, week),
              const SizedBox(height: RafiqTokens.s4),
              _xpCard(context, g),
              const SectionHeader('آخر ٧ أيام'),
              _last7(context, g),
              const SectionHeader('شاراتي'),
              _badges(context, g),
              const SectionHeader('خريطة المستويات'),
              _levelsMap(context, g),
              const SizedBox(height: RafiqTokens.s8),
            ],
          );
        },
      ),
    );
  }

  Widget _weekHero(BuildContext context, double? week) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      decoration: BoxDecoration(
        gradient: RafiqTokens.tealGradient,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        boxShadow: RafiqTokens.softShadow(RafiqTokens.teal, opacity: 0.3),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 92,
            height: 92,
            child: Stack(
              alignment: Alignment.center,
              children: [
                CircularProgressIndicator(
                  value: ((week ?? 0) / 100).clamp(0, 1).toDouble(),
                  strokeWidth: 9,
                  backgroundColor: Colors.white.withOpacity(0.35),
                  valueColor: const AlwaysStoppedAnimation(
                      RafiqTokens.onCardTeal),
                  strokeCap: StrokeCap.round,
                ),
                Text(
                  fmtScore(week),
                  style: const TextStyle(
                    color: RafiqTokens.onCardTeal,
                    fontWeight: FontWeight.w800,
                    fontSize: 22,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: RafiqTokens.s5),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'نتيجة الأسبوع',
                  style: TextStyle(
                    color: RafiqTokens.onCardTeal,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  'من ١٠٠ — متوسط مذاكرتك ودقتك أيام الأسبوع دي',
                  style: TextStyle(
                    color: RafiqTokens.onCardTeal.withOpacity(0.88),
                    fontSize: 13.5,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: RafiqTokens.s2),
                Text(
                  'دي غير نقاط تحدي اليوم وغير إجمالي XP',
                  style: TextStyle(
                    color: RafiqTokens.onCardTeal.withOpacity(0.75),
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
          if (theme.brightness == Brightness.dark) const SizedBox.shrink(),
        ],
      ),
    );
  }

  Widget _xpCard(BuildContext context, Map<String, dynamic> g) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final xpTotal = (g['xpTotal'] as num?)?.toInt() ?? 0;
    final level = (g['level'] as num?)?.toInt() ?? levelFromXp(xpTotal);
    final into = (g['levelProgress'] as num?)?.toInt() ?? xpTotal % 100;
    return Container(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _stat(context, Icons.star_rounded, RafiqTokens.marigold,
                  '$xpTotal', 'إجمالي XP من الأول'),
              _stat(context, Icons.bolt_rounded, RafiqTokens.terracotta,
                  '${(g['xpToday'] as num?)?.toInt() ?? 0}', 'XP النهارده'),
              _stat(context, Icons.school_rounded, RafiqTokens.cobalt,
                  '$level', 'المستوى'),
            ],
          ),
          const SizedBox(height: RafiqTokens.s4),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('تقدمك جوه المستوى $level',
                  style: theme.textTheme.titleSmall),
              Text('$into / 100 XP', style: theme.textTheme.bodySmall),
            ],
          ),
          const SizedBox(height: RafiqTokens.s2),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: (into / 100).clamp(0, 1).toDouble(),
              minHeight: 10,
              backgroundColor: RafiqTokens.marigold.withOpacity(0.15),
              valueColor:
                  const AlwaysStoppedAnimation(RafiqTokens.marigold),
            ),
          ),
          const SizedBox(height: RafiqTokens.s4),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _stat(
                  context,
                  Icons.local_fire_department_rounded,
                  RafiqTokens.terracotta,
                  '${(g['streak'] as num?)?.toInt() ?? 0}',
                  'أيام متتالية'),
              _stat(context, Icons.emoji_events_rounded, RafiqTokens.teal,
                  '${(g['bestStreak'] as num?)?.toInt() ?? 0}', 'أفضل سلسلة'),
              _stat(context, Icons.flag_rounded, RafiqTokens.plum,
                  '${(g['goalDaysLast7'] as num?)?.toInt() ?? 0} / 7',
                  'أيام الهدف (٧ أيام)'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _stat(BuildContext context, IconData icon, Color color, String value,
      String label) {
    final theme = Theme.of(context);
    return Column(
      children: [
        Icon(icon, color: color, size: 26),
        const SizedBox(height: RafiqTokens.s1),
        Text(value, style: theme.textTheme.titleLarge),
        Text(
          label,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurface.withOpacity(0.6),
          ),
          textAlign: TextAlign.center,
        ),
      ],
    );
  }

  Widget _last7(BuildContext context, Map<String, dynamic> g) {
    final theme = Theme.of(context);
    final days = (g['last7'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    if (days.isEmpty) {
      return Text('لسه مفيش نشاط الأسبوع ده',
          style: theme.textTheme.bodyMedium);
    }
    final maxXp = days.fold<int>(
        1, (m, d) => (d['xp'] as num?)?.toInt() != null &&
                (d['xp'] as num).toInt() > m
            ? (d['xp'] as num).toInt()
            : m);
    return SizedBox(
      height: 110,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          for (final d in days)
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Text('${(d['xp'] as num?)?.toInt() ?? 0}',
                      style: theme.textTheme.bodySmall),
                  const SizedBox(height: 4),
                  Container(
                    height:
                        8 + 56 * (((d['xp'] as num?)?.toInt() ?? 0) / maxXp),
                    margin: const EdgeInsets.symmetric(horizontal: 5),
                    decoration: BoxDecoration(
                      gradient: RafiqTokens.sunGradient,
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    (d['day']?.toString() ?? '').length >= 10
                        ? (d['day'].toString()).substring(5)
                        : d['day']?.toString() ?? '',
                    style: theme.textTheme.bodySmall?.copyWith(fontSize: 10.5),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _badges(BuildContext context, Map<String, dynamic> g) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final badges = (g['badges'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    if (badges.isEmpty) {
      return Text('لسه مفيش شارات', style: theme.textTheme.bodyMedium);
    }
    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
        maxCrossAxisExtent: 190,
        mainAxisExtent: 118,
        crossAxisSpacing: RafiqTokens.s3,
        mainAxisSpacing: RafiqTokens.s3,
      ),
      itemCount: badges.length,
      itemBuilder: (context, i) {
        final b = badges[i];
        final earned = b['earned'] == true;
        return Container(
          padding: const EdgeInsets.all(RafiqTokens.s3),
          decoration: BoxDecoration(
            color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
            borderRadius: BorderRadius.circular(RafiqTokens.rMd),
            boxShadow: RafiqTokens.cardShadow(dark),
            border: earned
                ? Border.all(
                    color: RafiqTokens.marigold.withOpacity(0.55), width: 1.5)
                : null,
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Opacity(
                opacity: earned ? 1 : 0.35,
                child: Text(b['emoji']?.toString() ?? '🏅',
                    style: const TextStyle(fontSize: 30)),
              ),
              const SizedBox(height: RafiqTokens.s1),
              Text(
                b['title']?.toString() ?? '',
                style: theme.textTheme.titleSmall,
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              Text(
                earned ? 'كسبتها ✓' : (b['desc']?.toString() ?? ''),
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurface.withOpacity(0.55),
                  fontSize: 11.5,
                ),
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _levelsMap(BuildContext context, Map<String, dynamic> g) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final xpTotal = (g['xpTotal'] as num?)?.toInt() ?? 0;
    final stations = buildLevelStations(xpTotal);
    return Column(
      children: [
        for (final s in stations)
          Container(
            margin: const EdgeInsets.only(bottom: RafiqTokens.s2),
            decoration: BoxDecoration(
              color:
                  dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
              borderRadius: BorderRadius.circular(RafiqTokens.rMd),
              boxShadow: RafiqTokens.cardShadow(dark),
              border: s.state == 'current'
                  ? Border.all(color: RafiqTokens.teal, width: 1.6)
                  : null,
            ),
            child: ListTile(
              leading: CircleAvatar(
                backgroundColor: s.state == 'locked'
                    ? theme.colorScheme.onSurface.withOpacity(0.12)
                    : s.state == 'done'
                        ? RafiqTokens.success.withOpacity(0.16)
                        : RafiqTokens.teal.withOpacity(0.16),
                child: Text(
                  s.state == 'locked' ? '🔒' : s.emoji,
                  style: const TextStyle(fontSize: 17),
                ),
              ),
              title: Text('المستوى ${s.level} — ${s.activityLabel}',
                  style: theme.textTheme.titleSmall),
              subtitle: Text(
                s.state == 'done'
                    ? 'خلصته ✓'
                    : s.state == 'current'
                        ? 'إنت هنا دلوقتي — فاضل ${100 - xpTotal % 100} XP للمستوى الجاي'
                        : 'بيفتح عند ${s.requiredXp} XP (فاضل ${s.xpToUnlock})',
                style: theme.textTheme.bodySmall,
              ),
              trailing: s.target != null && s.state != 'locked'
                  ? const Icon(Icons.arrow_forward_ios_rounded, size: 15)
                  : s.target == null
                      ? Text('قريبًا في التطبيق',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color:
                                theme.colorScheme.onSurface.withOpacity(0.5),
                            fontSize: 11,
                          ))
                      : null,
              onTap: s.target != null && s.state != 'locked'
                  ? () => widget.onOpenTarget?.call(s.target!)
                  : null,
            ),
          ),
      ],
    );
  }
}
