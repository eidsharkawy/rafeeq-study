import 'package:auto_size_text/auto_size_text.dart';
import 'package:flutter/material.dart';

import '../api.dart';
import '../prefs.dart';
import '../subject_names.dart';
import '../theme.dart';
import '../widgets.dart';
import 'challenges.dart';
import 'exams.dart';
import 'homework.dart';
import 'parent_quizzes_student.dart';
import 'saturday_focus.dart';
import 'focus.dart';
import 'history.dart';
import 'honor.dart';
import 'library.dart';
import 'mistakes.dart';
import 'my_books.dart';
import 'plan.dart';
import 'progress.dart';
import 'quiz.dart';
import 'review.dart';
import 'settings.dart';

/// الهيكل الرئيسي بعد الدخول: bottom nav على العروض الضيقة،
/// وnavigation rail من 840px — تجربة لمس أصلية حسب العرض.
class HomeShell extends StatefulWidget {
  const HomeShell({
    super.key,
    required this.api,
    required this.student,
    required this.onLogout,
    this.prefs,
    this.onStudentChanged,
  });

  final Api api;
  final Map<String, dynamic> student;
  final VoidCallback onLogout;
  final StudentPrefsController? prefs;
  final VoidCallback? onStudentChanged;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tab = 0;

  /// وجهات خريطة المستويات: تبويبات بتتبدل، وشاشات بتتفتح فوق الشل.
  void _openTarget(BuildContext context, String target) {
    switch (target) {
      case 'review':
        setState(() => _tab = 2);
      case 'mistakes':
        setState(() => _tab = 3);
      case 'challenges':
        setState(() => _tab = 4);
      case 'library':
        setState(() => _tab = 1);
      case 'plan':
        Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => PlanScreen(api: widget.api)),
        );
      case 'focus':
        Navigator.of(context).push(
          MaterialPageRoute(
              builder: (_) => FocusTimerScreen(api: widget.api)),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.of(context).size.width >= 840;
    final pages = [
      SubjectsTab(api: widget.api, student: widget.student),
      LibraryTab(api: widget.api),
      ReviewTab(api: widget.api),
      MistakesTab(api: widget.api),
      ChallengesTab(api: widget.api),
      ProfileTab(
        api: widget.api,
        student: widget.student,
        onLogout: widget.onLogout,
        prefs: widget.prefs,
        onStudentChanged: widget.onStudentChanged ?? () {},
        onOpenTarget: (target) => _openTarget(context, target),
      ),
    ];
    final body = IndexedStack(index: _tab, children: pages);
    if (wide) {
      return Scaffold(
        body: Row(
          children: [
            NavigationRail(
              selectedIndex: _tab,
              onDestinationSelected: (i) => setState(() => _tab = i),
              labelType: NavigationRailLabelType.all,
              leading: Padding(
                padding: const EdgeInsets.symmetric(vertical: RafiqTokens.s4),
                child: Container(
                  width: 52,
                  height: 52,
                  decoration: BoxDecoration(
                    gradient: RafiqTokens.brandGradient,
                    borderRadius: BorderRadius.circular(RafiqTokens.rSm + 2),
                  ),
                  child: const Icon(Icons.school_rounded, color: Colors.white),
                ),
              ),
              destinations: const [
                NavigationRailDestination(
                  icon: Icon(Icons.home_outlined),
                  selectedIcon: Icon(Icons.home_rounded),
                  label: Text('الرئيسية'),
                ),
                NavigationRailDestination(
                  icon: Icon(Icons.menu_book_outlined),
                  selectedIcon: Icon(Icons.menu_book_rounded),
                  label: Text('المكتبة'),
                ),
                NavigationRailDestination(
                  icon: Icon(Icons.today_outlined),
                  selectedIcon: Icon(Icons.today_rounded),
                  label: Text('مراجعة اليوم'),
                ),
                NavigationRailDestination(
                  icon: Icon(Icons.fact_check_outlined),
                  selectedIcon: Icon(Icons.fact_check_rounded),
                  label: Text('بنك الأخطاء'),
                ),
                NavigationRailDestination(
                  icon: Icon(Icons.emoji_events_outlined),
                  selectedIcon: Icon(Icons.emoji_events_rounded),
                  label: Text('تحدي اليوم'),
                ),
                NavigationRailDestination(
                  icon: Icon(Icons.person_outline_rounded),
                  selectedIcon: Icon(Icons.person_rounded),
                  label: Text('حسابي'),
                ),
              ],
            ),
            const VerticalDivider(width: 1),
            Expanded(child: body),
          ],
        ),
      );
    }
    return Scaffold(
      body: body,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home_rounded),
            label: 'الرئيسية',
          ),
          NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book_rounded),
            label: 'المكتبة',
          ),
          NavigationDestination(
            icon: Icon(Icons.today_outlined),
            selectedIcon: Icon(Icons.today_rounded),
            label: 'المراجعة',
          ),
          NavigationDestination(
            icon: Icon(Icons.fact_check_outlined),
            selectedIcon: Icon(Icons.fact_check_rounded),
            label: 'الأخطاء',
          ),
          NavigationDestination(
            icon: Icon(Icons.emoji_events_outlined),
            selectedIcon: Icon(Icons.emoji_events_rounded),
            label: 'التحدي',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline_rounded),
            selectedIcon: Icon(Icons.person_rounded),
            label: 'حسابي',
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------

class SubjectsTab extends StatefulWidget {
  const SubjectsTab({super.key, required this.api, required this.student});

  final Api api;
  final Map<String, dynamic> student;

  @override
  State<SubjectsTab> createState() => _SubjectsTabState();
}

class _SubjectsTabState extends State<SubjectsTab> {
  late Future<
          ({List<Map<String, dynamic>> folders, Map<String, dynamic>? game})>
      _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<({List<Map<String, dynamic>> folders, Map<String, dynamic>? game})>
      _load() async {
    final folders = await widget.api.folders();
    final game = await widget.api.gamification();
    return (folders: folders, game: game);
  }

  void _reload() => setState(() => _future = _load());

  List<Map<String, dynamic>> _roots(List<Map<String, dynamic>> all) {
    final subjects = all.where((f) => f['kind'] == 'subject').toList();
    if (subjects.isNotEmpty) return subjects;
    final ids = all.map((f) => f['id']?.toString()).toSet();
    return all
        .where((f) =>
            f['parent_id'] == null || !ids.contains(f['parent_id']?.toString()))
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final name = widget.student['name']?.toString() ?? '';
    final firstName = name.split(' ').first;
    return SafeArea(
      child: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return _skeleton(firstName);
          }
          if (snap.hasError) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل موادك',
              subtitle: 'تأكد من الاتصال وحاول مرة أخرى',
              actionLabel: 'إعادة المحاولة',
              onAction: _reload,
            );
          }
          final data = snap.data!;
          final roots = _roots(data.folders);
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: CustomScrollView(
              slivers: [
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(
                    RafiqTokens.s5,
                    RafiqTokens.s5,
                    RafiqTokens.s5,
                    0,
                  ),
                  sliver: SliverToBoxAdapter(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        _greeting(theme, firstName),
                        const SizedBox(height: RafiqTokens.s4),
                        const _DiceRow(),
                        if (data.game != null) ...[
                          const SizedBox(height: RafiqTokens.s5),
                          _goalHero(theme, data.game!),
                        ],
                        PlanBanner(api: widget.api),
                        _quickCards(theme),
                        const SectionHeader('موادي'),
                      ],
                    ),
                  ),
                ),
                if (roots.isEmpty)
                  const SliverFillRemaining(
                    hasScrollBody: false,
                    child: EmptyState(
                      icon: Icons.library_books_rounded,
                      title: 'لا توجد مواد بعد',
                      subtitle: 'ستظهر موادك هنا فور إضافتها',
                    ),
                  )
                else
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(
                      RafiqTokens.s5,
                      0,
                      RafiqTokens.s5,
                      RafiqTokens.s8,
                    ),
                    sliver: SliverGrid(
                      gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
                        maxCrossAxisExtent:
                            MediaQuery.of(context).size.width >= 840
                                ? 340
                                : 260,
                        mainAxisExtent: 152,
                        crossAxisSpacing: RafiqTokens.s3,
                        mainAxisSpacing: RafiqTokens.s3,
                      ),
                      delegate: SliverChildBuilderDelegate(
                        (context, i) => SubjectCard(
                          folder: roots[i],
                          subjectRoot: true,
                          onTap: () => _openFolder(roots[i]),
                        ),
                        childCount: roots.length,
                      ),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _skeleton(String firstName) {
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      children: [
        _greeting(Theme.of(context), firstName),
        const SizedBox(height: RafiqTokens.s5),
        const Skeleton(height: 128, radius: RafiqTokens.rLg),
        const SectionHeader('موادي'),
        const SkeletonCard(),
        const SizedBox(height: RafiqTokens.s3),
        const SkeletonCard(),
        const SizedBox(height: RafiqTokens.s3),
        const SkeletonCard(),
      ],
    );
  }

  Widget _greeting(ThemeData theme, String firstName) {
    final colorHex = widget.student['color']?.toString();
    return Row(
      children: [
        Container(
          width: 58,
          height: 58,
          decoration: BoxDecoration(
            gradient: RafiqTokens.sunGradient,
            shape: BoxShape.circle,
            boxShadow:
                RafiqTokens.softShadow(RafiqTokens.marigold, opacity: 0.35),
          ),
          alignment: Alignment.center,
          child: Text(
            firstName.isNotEmpty ? firstName.characters.first : 'ر',
            style: const TextStyle(
              color: RafiqTokens.inkLight,
              fontSize: 24,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        const SizedBox(width: RafiqTokens.s3),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'أهلًا يا $firstName',
                style: theme.textTheme.headlineMedium,
              ),
              Text(
                widget.student['grade_level']?.toString() ?? '',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurface.withOpacity(0.6),
                ),
              ),
            ],
          ),
        ),
        if (colorHex != null) const SizedBox.shrink(),
      ],
    );
  }

  Widget _goalHero(ThemeData theme, Map<String, dynamic> g) {
    final pct = ((g['goalPct'] as num?) ?? 0).clamp(0, 100) / 100.0;
    final xp = (g['xpTotal'] as num?)?.toInt() ?? 0;
    final level = (g['level'] as num?)?.toInt() ?? 1;
    final streak = (g['streak'] as num?)?.toInt() ?? 0;
    final dark = theme.brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      decoration: BoxDecoration(
        gradient: RafiqTokens.brandGradient,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        boxShadow:
            RafiqTokens.softShadow(RafiqTokens.terracotta, opacity: 0.35),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 84,
            height: 84,
            child: Stack(
              alignment: Alignment.center,
              children: [
                CircularProgressIndicator(
                  value: pct.toDouble(),
                  strokeWidth: 9,
                  backgroundColor: Colors.white.withOpacity(0.25),
                  valueColor: const AlwaysStoppedAnimation(Colors.white),
                  strokeCap: StrokeCap.round,
                ),
                Text(
                  '${(pct * 100).round()}%',
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 17,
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
                  'هدف اليوم',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  g['goalReachedToday'] == true
                      ? 'أحسنت! وصلت لهدفك اليوم'
                      : 'فاضل ${g['goalRemaining'] ?? ''} ${g['goalUnitLabel'] ?? ''} على هدفك',
                  style: TextStyle(
                    color: Colors.white.withOpacity(0.9),
                    fontSize: 14,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: RafiqTokens.s3),
                Wrap(
                  spacing: RafiqTokens.s2,
                  runSpacing: RafiqTokens.s2,
                  children: [
                    _heroChip(Icons.star_rounded, '$xp نقطة'),
                    _heroChip(Icons.school_rounded, 'مستوى $level'),
                    if (streak > 0)
                      _heroChip(Icons.local_fire_department_rounded,
                          '$streak يوم متتالي'),
                  ],
                ),
              ],
            ),
          ),
          if (dark) const SizedBox.shrink(),
        ],
      ),
    );
  }

  Widget _heroChip(IconData icon, String label) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: Colors.white.withOpacity(0.18),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: Colors.white),
            const SizedBox(width: 5),
            Text(
              label,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
      );

  void _openFolder(Map<String, dynamic> folder) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => FolderScreen(api: widget.api, folder: folder),
      ),
    );
  }

  /// كروت سريعة زي كروت الويب في الرئيسية: مؤقت التركيز ولوحة الشرف.
  Widget _quickCards(ThemeData theme) {
    Widget card({
      required IconData icon,
      required String title,
      required String subtitle,
      required Gradient gradient,
      required VoidCallback onTap,
    }) {
      return Expanded(
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rMd),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            decoration: BoxDecoration(
              gradient: gradient,
              borderRadius: BorderRadius.circular(RafiqTokens.rMd),
              border: Border.all(color: RafiqTokens.inkLight, width: 3),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(icon, color: RafiqTokens.inkLight, size: 26),
                const SizedBox(height: RafiqTokens.s2),
                Text(
                  title,
                  style: const TextStyle(
                    color: RafiqTokens.inkLight,
                    fontSize: 15.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  subtitle,
                  style: TextStyle(
                    color: RafiqTokens.inkLight.withOpacity(0.8),
                    fontSize: 12,
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.only(top: RafiqTokens.s4),
      child: Row(
        children: [
          card(
            icon: Icons.timer_rounded,
            title: 'مؤقت التركيز',
            subtitle: '١٥ أو ٢٥ دقيقة تركيز = XP',
            gradient: RafiqTokens.tealGradient,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(
                  builder: (_) => FocusTimerScreen(api: widget.api)),
            ),
          ),
          const SizedBox(width: RafiqTokens.s3),
          card(
            icon: Icons.emoji_events_rounded,
            title: 'لوحة الشرف',
            subtitle: 'ترتيب العيلة الأسبوع ده',
            gradient: RafiqTokens.sunGradient,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => HonorScreen(api: widget.api)),
            ),
          ),
        ],
      ),
    );
  }
}

/// صفّ مربعات ملوّنة صغيرة — بصمة بصرية مرحة بروح الاستراحة
/// (٦ ألوان مشبعة، حدّ حبر، زوايا 7px).
class _DiceRow extends StatelessWidget {
  const _DiceRow();

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    const colors = [
      RafiqTokens.cardYellow,
      RafiqTokens.cardTeal,
      RafiqTokens.badgeRed,
      RafiqTokens.cardViolet,
      RafiqTokens.cardOrange,
      RafiqTokens.cardBlue,
    ];
    return Row(
      children: [
        for (final c in colors)
          Container(
            width: 22,
            height: 22,
            margin: const EdgeInsetsDirectional.only(end: 6),
            decoration: BoxDecoration(
              color: c,
              borderRadius: BorderRadius.circular(7),
              border: Border.all(
                color: dark ? RafiqTokens.inkDark : RafiqTokens.inkLight,
                width: 2,
              ),
            ),
          ),
      ],
    );
  }
}

/// كارت مجلد/مادة. في وضع [subjectRoot] (كروت مواد الرئيسية) العنوان
/// الرئيسي هو الاسم المختصر للمادة واسم الكتاب سطر ثانوي تحته، وفي
/// شجرة المجلدات العنوان هو اسم المجلد نفسه. العنوان في الحالتين
/// AutoSize: بيلف لحد سطرين وبيصغّر الخط تلقائيًا بدل القص الفوري.
class SubjectCard extends StatelessWidget {
  const SubjectCard({
    super.key,
    required this.folder,
    required this.onTap,
    this.subjectRoot = false,
  });

  final Map<String, dynamic> folder;
  final VoidCallback onTap;
  final bool subjectRoot;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final style = subjectStyle(folder['subject_type']?.toString());
    final cardColor = style.gradient.colors.first;
    final onCard = RafiqTokens.pairedTextFor(cardColor);
    final title = subjectRoot
        ? subjectShortName(folder)
        : folder['name']?.toString() ?? '';
    final rawBookLine = subjectRoot ? subjectBookLine(folder) : null;
    final qCount = (folder['questions_count'] as num?)?.toInt() ?? 0;
    final wCount = (folder['words_count'] as num?)?.toInt() ?? 0;
    final mastered = (folder['mastered_words_count'] as num?)?.toInt() ?? 0;
    final progress = wCount > 0 ? mastered / wCount : 0.0;
    return Container(
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        border: RafiqTokens.inkBorder(dark),
        boxShadow: RafiqTokens.cardShadow(dark),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rLg),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            child: LayoutBuilder(
              builder: (context, constraints) {
                // سطر الكتاب بيظهر بس لو الكارت عريض كفاية إنه يتشاف منه
                // جزء مفيد؛ في الكروت الضيقة (جوال) بيبقى مجرد قص مزعج
                // والاسم الكامل موجود جوه صفحة المادة نفسها.
                final bookLine =
                    constraints.maxWidth >= 190 ? rawBookLine : null;
                final compact = constraints.maxWidth < 210;
                return Row(
                  children: [
                    Container(
                      width: compact ? 46 : 56,
                      height: compact ? 46 : 56,
                      decoration: BoxDecoration(
                        color: Colors.white.withOpacity(0.35),
                        borderRadius:
                            BorderRadius.circular(RafiqTokens.rSm + 2),
                        border: Border.all(
                          color: onCard.withOpacity(0.55),
                          width: 2,
                        ),
                      ),
                      child: Icon(style.icon,
                          color: onCard, size: compact ? 23 : 27),
                    ),
                    const SizedBox(width: RafiqTokens.s3),
                    Expanded(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          AutoSizeText(
                            title,
                            style: theme.textTheme.titleMedium
                                ?.copyWith(color: onCard),
                            maxLines: 1,
                            minFontSize: 12,
                            overflow: TextOverflow.ellipsis,
                          ),
                          if (bookLine != null) ...[
                            const SizedBox(height: 2),
                            Text(
                              bookLine,
                              style: theme.textTheme.bodySmall?.copyWith(
                                fontSize: 12,
                                color: onCard.withOpacity(0.75),
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                          const SizedBox(height: 3),
                          AutoSizeText(
                            [
                              if (qCount > 0) '$qCount سؤال',
                              if (wCount > 0) '$wCount كلمة',
                            ].join(' • '),
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: onCard.withOpacity(0.8),
                              fontWeight: FontWeight.w700,
                            ),
                            maxLines: 1,
                            minFontSize: 9,
                            overflow: TextOverflow.ellipsis,
                          ),
                          if (wCount > 0) ...[
                            const SizedBox(height: RafiqTokens.s2),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(99),
                              child: LinearProgressIndicator(
                                value: progress,
                                minHeight: 6,
                                backgroundColor:
                                    Colors.white.withOpacity(0.4),
                                valueColor: AlwaysStoppedAnimation(onCard),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    // زر تشغيل دائري منقلب اللون زي الموقع: دائرة حبر
                    // والسهم بلون الكرت (بيتخفى في الكروت الضيقة).
                    if (!compact)
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: dark
                            ? RafiqTokens.inkDark
                            : RafiqTokens.inkLight,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        Icons.arrow_forward_rounded,
                        size: 20,
                        color: cardColor,
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------

/// التنقل داخل شجرة المجلدات (مادة → وحدات → دروس) حتى أسئلة الدرس.
class FolderScreen extends StatefulWidget {
  const FolderScreen({super.key, required this.api, required this.folder});

  final Api api;
  final Map<String, dynamic> folder;

  @override
  State<FolderScreen> createState() => _FolderScreenState();
}

class _FolderScreenState extends State<FolderScreen> {
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.api.folderBundle(widget.folder['id'].toString());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.folder['name']?.toString() ?? '')),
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
              title: 'تعذر تحميل الدرس',
              actionLabel: 'إعادة المحاولة',
              onAction: () => setState(() {
                _future =
                    widget.api.folderBundle(widget.folder['id'].toString());
              }),
            );
          }
          final bundle = snap.data!;
          final children = (bundle['children'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .where((f) => f['hidden'] != true)
              .toList();
          final questions = (bundle['questions'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          if (children.isEmpty && questions.isEmpty) {
            return const EmptyState(
              icon: Icons.hourglass_empty_rounded,
              title: 'لا يوجد محتوى بعد',
              subtitle: 'سيظهر محتوى هذا الدرس هنا فور إضافته',
            );
          }
          return ListView(
            padding: const EdgeInsets.all(RafiqTokens.s5),
            children: [
              if (questions.isNotEmpty) ...[
                Container(
                  padding: const EdgeInsets.all(RafiqTokens.s5),
                  decoration: BoxDecoration(
                    gradient: RafiqTokens.tealGradient,
                    borderRadius: BorderRadius.circular(RafiqTokens.rLg),
                    boxShadow:
                        RafiqTokens.softShadow(RafiqTokens.teal, opacity: 0.3),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'أسئلة الدرس جاهزة',
                        style: TextStyle(
                          color: RafiqTokens.onCardTeal,
                          fontSize: 19,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        '${questions.length} سؤال للتدريب والمراجعة',
                        style: TextStyle(
                          color: RafiqTokens.onCardTeal.withOpacity(0.85),
                          fontSize: 14,
                        ),
                      ),
                      const SizedBox(height: RafiqTokens.s4),
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: RafiqTokens.inkLight,
                            foregroundColor: RafiqTokens.cardTeal,
                          ),
                          onPressed: () => Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => QuizScreen(
                                api: widget.api,
                                folderId: widget.folder['id'].toString(),
                                title: widget.folder['name']?.toString() ?? '',
                                preloaded: questions,
                              ),
                            ),
                          ),
                          icon: const Icon(Icons.play_arrow_rounded),
                          label: const Text('ابدأ الأسئلة'),
                        ),
                      ),
                    ],
                  ),
                ),
                const SectionHeader('الدروس الفرعية'),
              ],
              for (final child in children)
                Padding(
                  padding: const EdgeInsets.only(bottom: RafiqTokens.s3),
                  child: SubjectCard(
                    folder: child,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) =>
                            FolderScreen(api: widget.api, folder: child),
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

// ---------------------------------------------------------------------------

class ProfileTab extends StatelessWidget {
  const ProfileTab({
    super.key,
    required this.api,
    required this.student,
    required this.onLogout,
    this.prefs,
    required this.onStudentChanged,
    required this.onOpenTarget,
  });

  final Api api;
  final Map<String, dynamic> student;
  final VoidCallback onLogout;
  final StudentPrefsController? prefs;
  final VoidCallback onStudentChanged;
  final void Function(String target) onOpenTarget;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final name = student['name']?.toString() ?? '';
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s5),
        children: [
          const SizedBox(height: RafiqTokens.s4),
          Center(
            child: Column(
              children: [
                Container(
                  width: 92,
                  height: 92,
                  decoration: BoxDecoration(
                    gradient: RafiqTokens.brandGradient,
                    shape: BoxShape.circle,
                    boxShadow: RafiqTokens.softShadow(RafiqTokens.terracotta,
                        opacity: 0.35),
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    name.isNotEmpty ? name.characters.first : 'ر',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 38,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                const SizedBox(height: RafiqTokens.s3),
                Text(name, style: theme.textTheme.headlineSmall),
                Text(
                  student['grade_level']?.toString() ?? '',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.onSurface.withOpacity(0.6),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: RafiqTokens.s8),
          FutureBuilder(
            future: api.gamification(),
            builder: (context, snap) {
              if (!snap.hasData) return const SkeletonCard(height: 76);
              final g = snap.data!;
              return Container(
                padding: const EdgeInsets.symmetric(vertical: RafiqTokens.s5),
                decoration: BoxDecoration(
                  color:
                      dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
                  borderRadius: BorderRadius.circular(RafiqTokens.rMd),
                  boxShadow: RafiqTokens.cardShadow(dark),
                border: RafiqTokens.inkBorder(dark),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                  children: [
                    _stat(context, Icons.star_rounded, RafiqTokens.marigold,
                        '${(g['xpTotal'] as num?)?.toInt() ?? 0}', 'نقاطي'),
                    _stat(context, Icons.school_rounded, RafiqTokens.cobalt,
                        '${(g['level'] as num?)?.toInt() ?? 1}', 'مستواي'),
                    _stat(
                        context,
                        Icons.local_fire_department_rounded,
                        RafiqTokens.terracotta,
                        '${(g['streak'] as num?)?.toInt() ?? 0}',
                        'أيام متتالية'),
                  ],
                ),
              );
            },
          ),
          const SectionHeader('تقدمي وجوايزي'),
          _menuCard(
            context,
            icon: Icons.trending_up_rounded,
            color: RafiqTokens.teal,
            title: 'تقدمي',
            subtitle: 'نتيجة الأسبوع من ١٠٠، XP، المستويات، الشارات',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => ProgressScreen(
                  api: api,
                  onOpenTarget: (target) {
                    Navigator.of(context).pop();
                    onOpenTarget(target);
                  },
                ),
              ),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.emoji_events_rounded,
            color: RafiqTokens.marigold,
            title: 'لوحة الشرف وتحدي العيلة',
            subtitle: 'ترتيب الأسبوع وإعلان البطل الصوتي وجائزة البطل',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => HonorScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.assignment_rounded,
            color: RafiqTokens.cobalt,
            title: 'خطة المذاكرة',
            subtitle: 'مهام النهارده في خطتك وتقدم كل مهمة',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => PlanScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.assignment_turned_in_rounded,
            color: RafiqTokens.plum,
            title: 'الامتحانات والمحاكاة',
            subtitle: 'امتحان تجريبي بوقت، محاكي كامل بشهادة، وورقة إجابة',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => ExamSetupScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.fact_check_rounded,
            color: RafiqTokens.cobalt,
            title: 'محاكي كامل',
            subtitle: 'ورقة امتحان كاملة بمؤقت واحد وشهادة',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(
                  builder: (_) => ExamSetupScreen(api: api, simulator: true)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.quiz_rounded,
            color: RafiqTokens.teal,
            title: 'اختبارات ولي الأمر',
            subtitle: 'اختبارات اتبعتت لك — حلّها قبل الموعد (فيها أسئلة صورة الواجب المعتمدة)',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => StudentQuizzesScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.calendar_month_rounded,
            color: RafiqTokens.terracotta,
            title: 'اختبار السبت',
            subtitle: 'اختبار قصير من دفتر أخطاء الأسبوع',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => SaturdayTestScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.note_alt_rounded,
            color: RafiqTokens.terracotta,
            title: 'حل الواجب',
            subtitle: 'صوّر الواجب وحلّه مع رفيق أو لوحدك واكتب على الصفحة',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => HomeworkListScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.nightlight_rounded,
            color: RafiqTokens.cobalt,
            title: 'وضع امتحان الغد',
            subtitle: 'خطة الليلة المركزة من أضعف نقاطك',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => ExamTomorrowScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.center_focus_strong_rounded,
            color: RafiqTokens.plum,
            title: 'مراجعة مركزة',
            subtitle: 'مراجعة على نقاط الضعف بس',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => FocusReviewScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.timer_rounded,
            color: RafiqTokens.plum,
            title: 'مؤقت التركيز',
            subtitle: 'جلسات تركيز ١٥/٢٥ دقيقة بـXP',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => FocusTimerScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.history_rounded,
            color: RafiqTokens.terracotta,
            title: 'سجلي',
            subtitle: 'امتحاناتي وتحدياتي وتدريبي ودرجاتي',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => HistoryScreen(api: api)),
            ),
          ),
          _menuCard(
            context,
            icon: Icons.library_books_rounded,
            color: RafiqTokens.teal,
            title: 'اختيار كتبي',
            subtitle: 'إظهار وإخفاء كتب كل مادة',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => MyBooksScreen(api: api)),
            ),
          ),
          if (prefs != null)
            _menuCard(
              context,
              icon: Icons.settings_rounded,
              color: RafiqTokens.cobalt,
              title: 'إعداداتي ومظهر رفيق',
              subtitle: 'الثيم والوضع الليلي والخط والصوت وشخصيتي في الساحة',
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => StudentSettingsScreen(
                    api: api,
                    student: student,
                    prefs: prefs!,
                    onStudentChanged: onStudentChanged,
                  ),
                ),
              ),
            ),
          const SizedBox(height: RafiqTokens.s8),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              foregroundColor: RafiqTokens.danger,
              side: const BorderSide(color: RafiqTokens.danger),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(RafiqTokens.rSm + 4),
              ),
            ),
            onPressed: () async {
              await api.logout();
              onLogout();
            },
            icon: const Icon(Icons.logout_rounded),
            label: const Text('تسجيل الخروج',
                style: TextStyle(fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }

  Widget _menuCard(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    return Container(
      margin: const EdgeInsets.only(bottom: RafiqTokens.s3),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rMd),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            child: Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: color.withOpacity(0.14),
                    borderRadius:
                        BorderRadius.circular(RafiqTokens.rSm + 2),
                  ),
                  child: Icon(icon, color: color, size: 25),
                ),
                const SizedBox(width: RafiqTokens.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: theme.textTheme.titleMedium),
                      Text(
                        subtitle,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color:
                              theme.colorScheme.onSurface.withOpacity(0.6),
                        ),
                      ),
                    ],
                  ),
                ),
                Icon(
                  Icons.arrow_forward_ios_rounded,
                  size: 15,
                  color: theme.colorScheme.onSurface.withOpacity(0.35),
                ),
              ],
            ),
          ),
        ),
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
        ),
      ],
    );
  }
}
