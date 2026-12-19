import 'package:flutter/material.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets.dart';
import 'home.dart' show FolderScreen;

/// شاشة «خطة المذاكرة»: مهام اليوم من `/api/plan/today` بس (عقد الطالب
/// الوحيد). إنجاز المهمة تلقائي من نشاط الدرس الحقيقي — ضغط المهمة
/// بيفتح جلسة درسها بـlesson.id كـfolderId، ولما ترجع بنعمل refresh
/// فالمهمة بتظهر done لو اكتملت فعلًا.
class PlanScreen extends StatefulWidget {
  const PlanScreen({super.key, required this.api});

  final Api api;

  @override
  State<PlanScreen> createState() => _PlanScreenState();
}

class _PlanScreenState extends State<PlanScreen> {
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.api.planToday();
  }

  void _reload() => setState(() => _future = widget.api.planToday());

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('خطة المذاكرة')),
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
              title: 'تعذر تحميل خطتك',
              actionLabel: 'إعادة المحاولة',
              onAction: _reload,
            );
          }
          final plan = snap.data!['plan'];
          if (plan == null) {
            return const EmptyState(
              icon: Icons.event_note_rounded,
              title: 'مفيش خطة مذاكرة مفعّلة',
              subtitle:
                  'لما ولي الأمر يفعّل خطة مذاكرة هتظهر مهامك اليومية هنا',
            );
          }
          final p = Map<String, dynamic>.from(plan as Map);
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: [
                _header(context, p),
                const SectionHeader('مهام اليوم'),
                ..._taskTiles(context, p),
                const SizedBox(height: RafiqTokens.s8),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _header(BuildContext context, Map<String, dynamic> p) {
    final theme = Theme.of(context);
    final total = (p['total'] as num?)?.toInt() ?? 0;
    final done = (p['done'] as num?)?.toInt() ?? 0;
    final overdue = (p['overdueCount'] as num?)?.toInt() ?? 0;
    return Container(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      decoration: BoxDecoration(
        gradient: RafiqTokens.brandGradient,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        boxShadow:
            RafiqTokens.softShadow(RafiqTokens.terracotta, opacity: 0.3),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'خطة ${p['weekday'] ?? 'اليوم'}',
            style: const TextStyle(
              color: Colors.white,
              fontSize: 19,
              fontWeight: FontWeight.w800,
            ),
          ),
          Text(
            p['allDone'] == true
                ? 'برافو! خلصت كل مهام النهارده 🎉'
                : 'خلصت $done من $total مهام النهارده',
            style: TextStyle(
              color: Colors.white.withOpacity(0.92),
              fontSize: 14,
            ),
          ),
          const SizedBox(height: RafiqTokens.s3),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: total == 0 ? 0 : done / total,
              minHeight: 9,
              backgroundColor: Colors.white.withOpacity(0.25),
              valueColor: const AlwaysStoppedAnimation(Colors.white),
            ),
          ),
          const SizedBox(height: RafiqTokens.s3),
          Wrap(
            spacing: RafiqTokens.s2,
            runSpacing: RafiqTokens.s2,
            children: [
              if (overdue > 0)
                _chip(Icons.warning_amber_rounded, '$overdue مهمة متأخرة'),
              if (((p['streak'] as num?)?.toInt() ?? 0) > 0)
                _chip(Icons.local_fire_department_rounded,
                    'سلسلة الخطة: ${p['streak']} يوم'),
              _chip(Icons.flag_rounded,
                  'اختبار الدرس بيتحسب من ${p['threshold'] ?? 60}%'),
            ],
          ),
          if (theme.brightness == Brightness.dark) const SizedBox.shrink(),
        ],
      ),
    );
  }

  Widget _chip(IconData icon, String label) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: Colors.white.withOpacity(0.18),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: Colors.white),
            const SizedBox(width: 5),
            Text(
              label,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 12,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
      );

  List<Widget> _taskTiles(BuildContext context, Map<String, dynamic> p) {
    final items = (p['items'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    if (items.isEmpty) {
      return [
        const EmptyState(
          icon: Icons.task_alt_rounded,
          title: 'مفيش مهام النهارده',
          subtitle: 'يومك فاضي في الخطة — راجع دروسك بحرية',
        ),
      ];
    }
    return [for (final item in items) _taskTile(context, item)];
  }

  Widget _taskTile(BuildContext context, Map<String, dynamic> item) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final done = item['status']?.toString() == 'done';
    final overdue = item['overdue'] == true;
    final lesson = item['lesson'] is Map
        ? Map<String, dynamic>.from(item['lesson'] as Map)
        : <String, dynamic>{};
    final subject = item['subject'] is Map
        ? Map<String, dynamic>.from(item['subject'] as Map)
        : <String, dynamic>{};
    final progress = item['progress'] is Map
        ? Map<String, dynamic>.from(item['progress'] as Map)
        : null;
    final style = subjectStyle(subject['type']?.toString());
    return Container(
      margin: const EdgeInsets.only(bottom: RafiqTokens.s3),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
        border: overdue && !done
            ? Border.all(color: RafiqTokens.danger.withOpacity(0.5))
            : null,
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rMd),
          onTap: done
              ? null
              : () async {
                  final folder = <String, dynamic>{
                    'id': lesson['id'],
                    'name': lesson['name'],
                    'subject_type': subject['type'],
                  };
                  await Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) =>
                          FolderScreen(api: widget.api, folder: folder),
                    ),
                  );
                  // الإنجاز تلقائي: إعادة جلب الخطة هي اللي بتظهر done.
                  _reload();
                },
          child: Padding(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 50,
                  height: 50,
                  decoration: BoxDecoration(
                    gradient: done ? null : style.gradient,
                    color: done ? RafiqTokens.success : null,
                    borderRadius:
                        BorderRadius.circular(RafiqTokens.rSm + 2),
                  ),
                  child: Icon(
                    done ? Icons.check_rounded : style.icon,
                    color: Colors.white,
                    size: 25,
                  ),
                ),
                const SizedBox(width: RafiqTokens.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        lesson['name']?.toString() ?? 'درس',
                        style: theme.textTheme.titleMedium,
                      ),
                      Text(
                        subject['name']?.toString() ?? '',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color:
                              theme.colorScheme.onSurface.withOpacity(0.6),
                        ),
                      ),
                      if (progress != null) ...[
                        const SizedBox(height: RafiqTokens.s2),
                        Wrap(
                          spacing: RafiqTokens.s2,
                          runSpacing: RafiqTokens.s1,
                          children: _progressSteps(progress),
                        ),
                      ],
                      if (overdue && !done)
                        Padding(
                          padding: const EdgeInsets.only(top: RafiqTokens.s1),
                          child: Text(
                            'مهمة متأخرة من يوم فات — خلصها الأول',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: RafiqTokens.danger,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                if (!done)
                  const Icon(Icons.arrow_forward_ios_rounded, size: 16),
              ],
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _progressSteps(Map<String, dynamic> progress) {
    final steps = <Widget>[];
    void add(bool need, bool done, String label) {
      if (!need) return;
      steps.add(SoftChip(
        label: done ? '$label ✓' : label,
        color: done ? RafiqTokens.success : RafiqTokens.cobalt,
        icon: done ? Icons.check_rounded : Icons.circle_outlined,
      ));
    }

    add(progress['needSummary'] == true, progress['summaryDone'] == true,
        'الملخص');
    add(progress['needQuiz'] == true, progress['quizOk'] == true,
        'الاختبار');
    add(progress['needCards'] == true, progress['cardsDone'] == true,
        'البطاقات');
    add(progress['needWords'] == true, progress['wordsDone'] == true,
        'الكلمات');
    if (progress['noContent'] == true) {
      steps.add(const SoftChip(
        label: 'الدرس لسه ملوش محتوى',
        color: RafiqTokens.marigold,
        icon: Icons.hourglass_empty_rounded,
      ));
    }
    return steps;
  }
}

/// شريط خطة مختصر للرئيسية: بيظهر بس لو فيه خطة مفعّلة ومهام،
/// وبيفتح شاشة الخطة الكاملة.
class PlanBanner extends StatelessWidget {
  const PlanBanner({super.key, required this.api});

  final Api api;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder(
      future: api.planToday(),
      builder: (context, snap) {
        if (!snap.hasData) return const SizedBox.shrink();
        final plan = snap.data!['plan'];
        if (plan == null) return const SizedBox.shrink();
        final p = Map<String, dynamic>.from(plan as Map);
        final total = (p['total'] as num?)?.toInt() ?? 0;
        final done = (p['done'] as num?)?.toInt() ?? 0;
        if (total == 0) return const SizedBox.shrink();
        final theme = Theme.of(context);
        return Padding(
          padding: const EdgeInsets.only(top: RafiqTokens.s5),
          child: InkWell(
            borderRadius: BorderRadius.circular(RafiqTokens.rLg),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => PlanScreen(api: api)),
            ),
            child: Container(
              padding: const EdgeInsets.all(RafiqTokens.s4),
              decoration: BoxDecoration(
                gradient: RafiqTokens.tealGradient,
                borderRadius: BorderRadius.circular(RafiqTokens.rLg),
                boxShadow:
                    RafiqTokens.softShadow(RafiqTokens.teal, opacity: 0.28),
              ),
              child: Row(
                children: [
                  const Icon(Icons.assignment_rounded,
                      color: RafiqTokens.onCardTeal, size: 30),
                  const SizedBox(width: RafiqTokens.s3),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'خطة مذاكرة النهارده',
                          style: TextStyle(
                            color: RafiqTokens.onCardTeal,
                            fontSize: 16.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        Text(
                          p['allDone'] == true
                              ? 'خلصت كل مهام النهارده 🎉'
                              : 'خلصت $done من $total مهام — كمّل الباقي',
                          style: TextStyle(
                            color: RafiqTokens.onCardTeal.withOpacity(0.88),
                            fontSize: 13,
                          ),
                        ),
                        const SizedBox(height: RafiqTokens.s2),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(99),
                          child: LinearProgressIndicator(
                            value: total == 0 ? 0 : done / total,
                            minHeight: 7,
                            backgroundColor: Colors.white.withOpacity(0.25),
                            valueColor: const AlwaysStoppedAnimation(
                                RafiqTokens.onCardTeal),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Icon(Icons.arrow_forward_ios_rounded,
                      color: RafiqTokens.onCardTeal, size: 17),
                  if (theme.brightness == Brightness.dark)
                    const SizedBox.shrink(),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
