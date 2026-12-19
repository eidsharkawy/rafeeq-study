import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';

import '../api.dart';
import '../open_url.dart';
import '../theme.dart';
import '../widgets.dart';

/// لوحة ولي الأمر — نقل Flutter لقسم ١٠ من الجرد + دخول PIN واختيار
/// الطفل من قسم ١. نفس APIs الويب اللايف بالظبط، صفر تغيير باك إند.
/// الأعلام زي ما هي: تبويب جدول المذاكرة ورا studyPlanEnabled،
/// واختبارات الأولاد ورا parentQuizzesEnabled، وتبويبات المالك
/// (البلاغات/الإدارة) بتظهر للمالك بس — زي الويب.

// ---------- أدوات عرض/استخراج (مختبَرة) ----------

/// استخراج قائمة خرائط من رد API بأي شكل معروف عندنا:
/// قائمة مباشرة، أو تحت مفتاح من [keys]، أو أول قائمة جوه الرد.
List<Map<String, dynamic>> parentListFrom(
  Map<String, dynamic> data, [
  List<String> keys = const [],
]) {
  final direct = data['items'] ?? data['list'];
  for (final k in [...keys, 'children', 'folders', 'books', 'entries', 'rows', 'results', 'reports', 'parents', 'quizzes', 'homework', 'classes', 'certificates', 'exams', 'words', 'devices']) {
    final v = data[k];
    if (v is List) {
      return v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    }
  }
  if (direct is List) {
    return direct.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }
  for (final v in data.values) {
    if (v is List && v.isNotEmpty && v.first is Map) {
      return v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    }
  }
  return [];
}

/// تبويبات اللوحة حسب الأعلام — اللي ورا علم مقفول ما بيظهرش أصلًا.
List<String> parentTabIds(Map<String, dynamic> state) {
  final tabs = <String>[
    'summary', 'folders', 'ai', 'report', 'weekly', 'homework',
  ];
  if (state['studyPlanEnabled'] == true) tabs.add('plan');
  if (state['parentQuizzesEnabled'] == true) tabs.add('quizzes');
  tabs.addAll(['children', 'settings', 'more']);
  if (state['isOwner'] == true) tabs.addAll(['reports', 'admin']);
  return tabs;
}

const parentTabLabels = <String, String>{
  'summary': 'ملخص اليوم',
  'folders': 'المجلدات والمحتوى',
  'ai': 'استيراد AI Studio',
  'report': 'تقدم الطفل',
  'weekly': 'تقرير الأسبوع',
  'homework': 'الواجبات',
  'plan': 'جدول المذاكرة',
  'quizzes': 'اختبارات الأولاد',
  'children': 'إدارة الأطفال',
  'settings': 'الإعدادات والنسخ',
  'more': 'المزيد',
  'reports': 'بلاغات المحتوى',
  'admin': 'إدارة المستخدمين',
};

/// تحويل أي قيمة JSON لسطور عرض مقروءة (للكروت العامة).
List<(String, String)> flattenDisplay(dynamic value, [String prefix = '']) {
  final out = <(String, String)>[];
  if (value is Map) {
    for (final e in value.entries) {
      final k = prefix.isEmpty ? '${e.key}' : '$prefix · ${e.key}';
      if (e.value is Map) {
        out.addAll(flattenDisplay(e.value, k));
      } else if (e.value is List) {
        out.add((k, '${(e.value as List).length} عنصر'));
      } else if (e.value != null && '${e.value}'.isNotEmpty) {
        out.add((k, '${e.value}'));
      }
    }
  }
  return out.take(24).toList();
}

// ---------- بوابة ولي الأمر (PIN / Google / إعداد أول مرة) ----------

class ParentGateScreen extends StatefulWidget {
  const ParentGateScreen({super.key, required this.api});
  final Api api;

  @override
  State<ParentGateScreen> createState() => _ParentGateScreenState();
}

class _ParentGateScreenState extends State<ParentGateScreen> {
  Map<String, dynamic>? _state;
  String? _error;
  final _pin = TextEditingController();
  final _childName = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final s = await widget.api.parentState();
      if (!mounted) return;
      setState(() => _state = s);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'تعذر الاتصال بالسيرفر: $e');
    }
  }

  Future<void> _submitPin() async {
    final pin = _pin.text.trim();
    if (pin.length < 4) {
      setState(() => _error = 'أدخل رمز PIN (٤ أرقام على الأقل)');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final setup = _state?['pinConfigured'] != true;
      if (setup) {
        await widget.api.postJson2('/api/auth/parent', {
          'action': 'setup',
          'newPin': pin,
          'childName': _childName.text.trim(),
        });
      } else {
        await widget.api.parentPinLogin(pin);
      }
      await _load();
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e is ApiException ? e.toString() : 'حدث خطأ');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() {
    _pin.dispose();
    _childName.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = _state;
    if (s != null && s['authenticated'] == true) {
      return ParentDashboard(api: widget.api, parentState: s);
    }
    return Scaffold(
      appBar: AppBar(title: const Text('لوحة ولي الأمر')),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(RafiqTokens.s6),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.family_restroom_rounded,
                    size: 56, color: RafiqTokens.terracotta),
                const SizedBox(height: RafiqTokens.s4),
                Text('أهلًا بك في لوحة ولي الأمر',
                    style: Theme.of(context).textTheme.headlineSmall,
                    textAlign: TextAlign.center),
                const SizedBox(height: RafiqTokens.s2),
                const Text(
                  'تابع تقدم أولادك، وعدّل هدف اليوم، وراجع التقارير والواجبات.',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: RafiqTokens.s6),
                if (s == null && _error == null)
                  const CircularProgressIndicator()
                else ...[
                  if (s?['googleAuthConfigured'] == true) ...[
                    GradientButton(
                      label: 'الدخول بحساب Google',
                      icon: Icons.login_rounded,
                      onPressed: () =>
                          openExternalUrl('${widget.api.apiBase}/api/auth/google/start'),
                    ),
                    const SizedBox(height: RafiqTokens.s4),
                    const Text('أو برمز PIN:'),
                    const SizedBox(height: RafiqTokens.s3),
                  ],
                  if (s != null && s['pinConfigured'] != true) ...[
                    TextField(
                      controller: _childName,
                      decoration: const InputDecoration(
                        labelText: 'اسم الطفل (إعداد أول مرة)',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: RafiqTokens.s3),
                  ],
                  TextField(
                    controller: _pin,
                    keyboardType: TextInputType.number,
                    obscureText: true,
                    maxLength: 10,
                    onSubmitted: (_) => _submitPin(),
                    decoration: InputDecoration(
                      labelText: s != null && s['pinConfigured'] != true
                          ? 'اختر رمز PIN جديد'
                          : 'رمز PIN',
                      border: const OutlineInputBorder(),
                      prefixIcon: const Icon(Icons.pin_rounded),
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: RafiqTokens.s3),
                    Text(_error!,
                        style: const TextStyle(color: RafiqTokens.danger)),
                  ],
                  const SizedBox(height: RafiqTokens.s4),
                  GradientButton(
                    label: s != null && s['pinConfigured'] != true
                        ? 'إعداد والدخول'
                        : 'دخول',
                    icon: Icons.lock_open_rounded,
                    busy: _busy,
                    onPressed: _busy ? null : _submitPin,
                  ),
                  const SizedBox(height: RafiqTokens.s3),
                  const Text(
                    'ملحوظة: ٥ محاولات PIN غلط بتقفل الدخول ١٥ دقيقة (نفس قاعدة الويب).',
                    style: TextStyle(fontSize: 12),
                    textAlign: TextAlign.center,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ---------- اللوحة نفسها ----------

class ParentDashboard extends StatefulWidget {
  const ParentDashboard({super.key, required this.api, required this.parentState});
  final Api api;
  final Map<String, dynamic> parentState;

  @override
  State<ParentDashboard> createState() => _ParentDashboardState();
}

class _ParentDashboardState extends State<ParentDashboard> {
  List<Map<String, dynamic>> _children = [];
  String? _childId;
  int _tab = 0;
  bool _loadingKids = true;

  @override
  void initState() {
    super.initState();
    _loadKids();
  }

  Future<void> _loadKids() async {
    try {
      final data = await widget.api.parentChildren();
      final kids = parentListFrom(data, ['children']);
      if (!mounted) return;
      setState(() {
        _children = kids;
        _childId = data['activeChildId']?.toString() ??
            (kids.isNotEmpty ? kids.first['id']?.toString() : null);
        _loadingKids = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingKids = false);
    }
  }

  Future<void> _select(String id) async {
    setState(() => _childId = id);
    try {
      await widget.api.selectChild(id);
    } catch (_) {}
  }

  Future<void> _logout() async {
    await widget.api.parentLogout();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => ParentGateScreen(api: widget.api)),
      (r) => r.isFirst,
    );
  }

  @override
  Widget build(BuildContext context) {
    final tabs = parentTabIds(widget.parentState);
    final tabId = tabs[_tab.clamp(0, tabs.length - 1)];
    final wide = MediaQuery.of(context).size.width >= 840;
    final body = _loadingKids
        ? const Center(child: CircularProgressIndicator())
        : _tabBody(tabId);
    final content = Column(
      children: [
        _childBar(),
        Expanded(child: body),
      ],
    );
    return Scaffold(
      appBar: AppBar(
        title: const Text('لوحة ولي الأمر'),
        actions: [
          IconButton(
            icon: const Icon(Icons.logout_rounded),
            tooltip: 'تسجيل خروج ولي الأمر',
            onPressed: _logout,
          ),
        ],
      ),
      body: wide
          ? Row(children: [
              NavigationRail(
                selectedIndex: _tab.clamp(0, tabs.length - 1),
                onDestinationSelected: (i) => setState(() => _tab = i),
                labelType: NavigationRailLabelType.all,
                destinations: [
                  for (final t in tabs)
                    NavigationRailDestination(
                      icon: const Icon(Icons.circle_outlined, size: 14),
                      selectedIcon: const Icon(Icons.circle, size: 14),
                      label: Text(parentTabLabels[t] ?? t,
                          style: const TextStyle(fontSize: 11)),
                    ),
                ],
              ),
              const VerticalDivider(width: 1),
              Expanded(child: content),
            ])
          : content,
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: _tab.clamp(0, tabs.length - 1),
              onDestinationSelected: (i) => setState(() => _tab = i),
              destinations: [
                for (final t in tabs)
                  NavigationDestination(
                    icon: const Icon(Icons.circle_outlined, size: 14),
                    selectedIcon: const Icon(Icons.circle, size: 14),
                    label: parentTabLabels[t] ?? t,
                  ),
              ],
            ),
    );
  }

  Widget _childBar() {
    if (_children.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(RafiqTokens.s4),
        child: Text('لا يوجد أطفال مضافون بعد — أضف أول طفل من تبويب «إدارة الأطفال».'),
      );
    }
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(
          horizontal: RafiqTokens.s4, vertical: RafiqTokens.s3),
      child: Row(
        children: [
          for (final c in _children)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: RafiqTokens.s2),
              child: ChoiceChip(
                label: Text('${c['name'] ?? ''}'),
                selected: c['id']?.toString() == _childId,
                onSelected: (_) => _select(c['id'].toString()),
              ),
            ),
        ],
      ),
    );
  }

  Widget _tabBody(String tabId) {
    final api = widget.api;
    final childId = _childId;
    switch (tabId) {
      case 'summary':
        return childId == null
            ? const EmptyState(icon: Icons.child_care_rounded, title: 'اختر طفلًا أولًا')
            : _SummaryTab(api: api, childId: childId, key: ValueKey('sum-$childId'));
      case 'folders':
        return _FoldersTab(api: api, childId: childId, key: ValueKey('fol-$childId'));
      case 'ai':
        return _AiTab(api: api);
      case 'report':
        return childId == null
            ? const EmptyState(icon: Icons.child_care_rounded, title: 'اختر طفلًا أولًا')
            : _GenericDataTab(
                key: ValueKey('rep-$childId'),
                title: 'تقرير تقدم الطفل',
                loader: () async => [
                      await api.getJson('/api/reports/weekly', {'childId': childId}),
                      await api.getJson('/api/reports/weekly-subjects', {'childId': childId}),
                    ],
              );
      case 'weekly':
        return _WeeklyTab(api: api, childId: childId);
      case 'homework':
        return _HomeworkTab(api: api, childId: childId, key: ValueKey('hw-$childId'));
      case 'plan':
        return childId == null
            ? const EmptyState(icon: Icons.child_care_rounded, title: 'اختر طفلًا أولًا')
            : _GenericDataTab(
                key: ValueKey('plan-$childId'),
                title: 'جدول المذاكرة',
                loader: () async =>
                    [await api.getJson('/api/study-plan', {'childId': childId})],
              );
      case 'quizzes':
        return _QuizzesTab(api: api, childId: childId, key: ValueKey('qz-$childId'));
      case 'children':
        return _ChildrenTab(api: api, onChanged: _loadKids);
      case 'settings':
        return _SettingsTab(api: api, parentState: widget.parentState);
      case 'more':
        return _MoreTab(api: api, childId: childId, key: ValueKey('more-$childId'));
      case 'reports':
        return _ReportsTab(api: api);
      case 'admin':
        return _AdminTab(api: api);
      default:
        return const EmptyState(icon: Icons.dashboard_rounded, title: 'قريبًا');
    }
  }
}

// ---------- كروت/أدوات مشتركة ----------

class _DataCard extends StatelessWidget {
  const _DataCard({required this.title, required this.data, this.color});
  final String title;
  final dynamic data;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final rows = flattenDisplay(data);
    return Card(
      color: color,
      child: Padding(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: RafiqTokens.s2),
            if (rows.isEmpty)
              const Text('لا توجد بيانات للعرض حاليًا.')
            else
              for (final r in rows)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                          flex: 2,
                          child: Text(r.$1,
                              style: const TextStyle(fontWeight: FontWeight.w600))),
                      Expanded(flex: 3, child: Text(r.$2)),
                    ],
                  ),
                ),
          ],
        ),
      ),
    );
  }
}

class _GenericDataTab extends StatefulWidget {
  const _GenericDataTab({super.key, required this.title, required this.loader});
  final String title;
  final Future<List<Map<String, dynamic>>> Function() loader;

  @override
  State<_GenericDataTab> createState() => _GenericDataTabState();
}

class _GenericDataTabState extends State<_GenericDataTab> {
  late Future<List<Map<String, dynamic>>> _future = widget.loader();

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _future,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return EmptyState(
            icon: Icons.cloud_off_rounded,
            title: 'تعذر تحميل البيانات',
            subtitle: '${snap.error}',
          );
        }
        final parts = snap.data ?? [];
        return RefreshIndicator(
          onRefresh: () async => setState(() => _future = widget.loader()),
          child: ListView(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            children: [
              SectionHeader(widget.title),
              for (var i = 0; i < parts.length; i++)
                _DataCard(title: parts.length > 1 ? 'قسم ${i + 1}' : widget.title, data: parts[i]),
            ],
          ),
        );
      },
    );
  }
}

// ---------- ملخص اليوم ----------

class _SummaryTab extends StatefulWidget {
  const _SummaryTab({super.key, required this.api, required this.childId});
  final Api api;
  final String childId;

  @override
  State<_SummaryTab> createState() => _SummaryTabState();
}

class _SummaryTabState extends State<_SummaryTab> {
  Map<String, dynamic>? _dash;
  Map<String, dynamic>? _gami;
  Map<String, dynamic>? _insights;
  Map<String, dynamic>? _perf;
  Map<String, dynamic>? _wow;
  String? _error;
  bool _loading = true;
  int _goalValue = 50;
  String _goalType = 'xp';
  bool _savingGoal = false;
  final AudioPlayer _player = AudioPlayer();
  String _voiceState = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final dash = await widget.api
          .getJson('/api/reports/smart-dashboard', {'childId': widget.childId});
      Map<String, dynamic>? gami;
      try {
        gami = await widget.api
            .getJson('/api/gamification', {'childId': widget.childId});
      } catch (_) {}
      Map<String, dynamic>? ins, perf, wow;
      try {
        ins = await widget.api.getJson('/api/parent/insights');
      } catch (_) {}
      try {
        perf = await widget.api.getJson('/api/parent/perf-insights');
      } catch (_) {}
      try {
        wow = await widget.api.getJson('/api/parent/wow');
      } catch (_) {}
      final summary = gami?['summary'];
      if (summary is Map) {
        _goalType = summary['dailyGoalType'] == 'questions' ? 'questions' : 'xp';
        final v = _goalType == 'questions'
            ? summary['dailyGoalQuestions']
            : summary['dailyGoal'];
        if (v is num) _goalValue = v.toInt();
      }
      if (!mounted) return;
      setState(() {
        _dash = dash;
        _gami = gami;
        _insights = ins;
        _perf = perf;
        _wow = wow;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  Future<void> _saveGoal() async {
    setState(() => _savingGoal = true);
    try {
      await widget.api.postJson2('/api/gamification', {
        'action': 'goal',
        'childId': widget.childId,
        'dailyGoal': _goalValue,
        'goalType': _goalType,
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('اتحفظ هدف اليوم')));
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('تعذر حفظ الهدف: $e')));
    } finally {
      if (mounted) setState(() => _savingGoal = false);
    }
  }

  Future<void> _voiceReport() async {
    setState(() => _voiceState = 'جاري تجهيز التقرير الصوتي…');
    try {
      final data = await widget.api.getJson('/api/parent/voice-report');
      final key = (data['cacheKey'] ?? data['key'])?.toString();
      if (data['state'] == 'ready' && key != null) {
        await _player.setUrl(
          '${widget.api.apiBase}/api/parent/voice-report/audio?key=$key',
          headers: widget.api.imageHeaders(),
        );
        await _player.play();
        setState(() => _voiceState = 'بيتشغّل دلوقتي بصوت Phonon');
      } else {
        setState(() => _voiceState = 'التقرير الصوتي لسه بيتجهّز — جرّب كمان شوية');
      }
    } catch (e) {
      setState(() => _voiceState = 'تعذر تجهيز التقرير الصوتي: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return EmptyState(
          icon: Icons.cloud_off_rounded,
          title: 'تعذر تحميل ملخص اليوم',
          subtitle: _error);
    }
    final summary = _gami?['summary'];
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          const SectionHeader('ملخص اليوم'),
          if (_dash != null) _DataCard(title: 'اللوحة الذكية', data: _dash, color: RafiqTokens.cardYellow),
          if (summary is Map)
            _DataCard(
              title: 'أرقام اليوم (نتيجة الأسبوع /١٠٠ منفصلة عن نقاط التحدي وXP)',
              data: summary,
              color: RafiqTokens.cardTeal,
            ),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(RafiqTokens.s4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('هدف اليوم', style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: RafiqTokens.s2),
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'xp', label: Text('نقاط XP')),
                      ButtonSegment(value: 'questions', label: Text('أسئلة منتهية')),
                    ],
                    selected: {_goalType},
                    onSelectionChanged: (s) =>
                        setState(() => _goalType = s.first),
                  ),
                  Row(
                    children: [
                      IconButton(
                        icon: const Icon(Icons.remove_circle_outline),
                        onPressed: () => setState(
                            () => _goalValue = (_goalValue - 5).clamp(5, 500)),
                      ),
                      Expanded(
                        child: Text('$_goalValue',
                            textAlign: TextAlign.center,
                            style: Theme.of(context).textTheme.headlineSmall),
                      ),
                      IconButton(
                        icon: const Icon(Icons.add_circle_outline),
                        onPressed: () => setState(
                            () => _goalValue = (_goalValue + 5).clamp(5, 500)),
                      ),
                    ],
                  ),
                  GradientButton(
                    label: 'حفظ الهدف',
                    icon: Icons.save_rounded,
                    busy: _savingGoal,
                    onPressed: _savingGoal ? null : _saveGoal,
                  ),
                ],
              ),
            ),
          ),
          Card(
            child: ListTile(
              leading: const Icon(Icons.record_voice_over_rounded),
              title: const Text('التقرير الصوتي الأسبوعي (Phonon)'),
              subtitle: Text(_voiceState.isEmpty ? 'اسمع ملخص الأسبوع بصوت طبيعي' : _voiceState),
              trailing: IconButton(
                icon: const Icon(Icons.play_circle_fill_rounded, size: 36),
                onPressed: _voiceReport,
              ),
            ),
          ),
          if (_insights != null) _DataCard(title: 'رؤى الأداء', data: _insights),
          if (_perf != null) _DataCard(title: 'رؤى الأداء التفصيلية', data: _perf),
          if (_wow != null) _DataCard(title: 'كروت Wow', data: _wow, color: RafiqTokens.cardGold),
        ],
      ),
    );
  }
}

// ---------- المجلدات والمحتوى والترمات ----------

class _FoldersTab extends StatefulWidget {
  const _FoldersTab({super.key, required this.api, required this.childId});
  final Api api;
  final String? childId;

  @override
  State<_FoldersTab> createState() => _FoldersTabState();
}

class _FoldersTabState extends State<_FoldersTab> {
  Map<String, dynamic>? _terms;
  List<Map<String, dynamic>> _folders = [];
  List<Map<String, dynamic>> _books = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final terms = await widget.api.getJson('/api/parent/terms');
      final folders = await widget.api.folders();
      Map<String, dynamic> booksData = {};
      try {
        booksData = await widget.api.getJson('/api/books');
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _terms = terms;
        _folders = folders;
        _books = parentListFrom(booksData, ['books']);
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  Future<void> _termAction(Map<String, dynamic> body, String okMsg) async {
    try {
      await widget.api.postJson2('/api/parent/terms', body);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(okMsg)));
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('تعذر التنفيذ: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return EmptyState(icon: Icons.cloud_off_rounded, title: 'تعذر التحميل', subtitle: _error);
    }
    final termChildren = parentListFrom(_terms ?? {}, ['children']);
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          const SectionHeader('إدارة الترمات والأرشفة (من غير حذف)'),
          if (_terms != null) _DataCard(title: 'حالة الترمات', data: _terms),
          for (final c in termChildren)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(RafiqTokens.s3),
                child: Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text('${c['name'] ?? ''}',
                        style: const TextStyle(fontWeight: FontWeight.w700)),
                    FilledButton.tonal(
                      onPressed: () => _termAction(
                        {'action': 'start-second-term', 'childId': c['id']},
                        'بدأ الترم الثاني — اتأرشف الترم الأول من غير حذف',
                      ),
                      child: const Text('بدء الترم الثاني'),
                    ),
                    FilledButton.tonal(
                      onPressed: () => _termAction(
                        {
                          'action': 'show-first-term',
                          'childId': c['id'],
                          'show': c['showFirstTerm'] != true,
                        },
                        'اتعدّلت إظهار/إخفاء الترم الأول',
                      ),
                      child: const Text('إظهار/إخفاء الترم الأول'),
                    ),
                    OutlinedButton(
                      onPressed: () => _termAction(
                        {'action': 'revert-term', 'childId': c['id']},
                        'اتلغى بدء الترم الثاني',
                      ),
                      child: const Text('تراجع'),
                    ),
                  ],
                ),
              ),
            ),
          const SectionHeader('المواد والدروس'),
          if (_folders.isEmpty)
            const Text('لا توجد مجلدات للعرض.')
          else
            for (final f in _folders)
              ListTile(
                leading: const Icon(Icons.folder_rounded),
                title: Text('${f['title'] ?? f['name'] ?? ''}'),
                subtitle: Text(
                    '${f['subject_type'] ?? f['subject'] ?? ''} · ترم ${f['term'] ?? '—'}'),
                trailing: PopupMenuButton<int>(
                  tooltip: 'تعيين الترم',
                  itemBuilder: (_) => const [
                    PopupMenuItem(value: 1, child: Text('ترم ١')),
                    PopupMenuItem(value: 2, child: Text('ترم ٢')),
                  ],
                  onSelected: (t) => _termAction(
                    {'action': 'set-folder-term', 'folderId': f['id'], 'term': t},
                    'اتعيّن ترم المجلد',
                  ),
                  icon: const Icon(Icons.more_vert),
                ),
              ),
          const SectionHeader('الكتب'),
          if (_books.isEmpty)
            const Text('لا توجد كتب للعرض.')
          else
            for (final b in _books)
              ListTile(
                leading: const Icon(Icons.menu_book_rounded),
                title: Text('${b['title'] ?? b['name'] ?? ''}'),
                subtitle: Text('${b['pages'] ?? b['page_count'] ?? ''} صفحة'),
                trailing: PopupMenuButton<int>(
                  tooltip: 'تعيين ترم الكتاب',
                  itemBuilder: (_) => const [
                    PopupMenuItem(value: 1, child: Text('ترم ١')),
                    PopupMenuItem(value: 2, child: Text('ترم ٢')),
                  ],
                  onSelected: (t) => _termAction(
                    {'action': 'set-book-term', 'bookId': b['id'], 'term': t},
                    'اتعيّن ترم الكتاب',
                  ),
                  icon: const Icon(Icons.more_vert),
                ),
              ),
          const Card(
            child: Padding(
              padding: EdgeInsets.all(RafiqTokens.s4),
              child: Text(
                'فاصل الكتب BookSplitter: تقسيم كتاب مرفوع لدروس بيتم من تبويب «استيراد AI Studio» في الويب — '
                'النقل الكامل محتاج رافع ملفات (لسه، موثّق في الجرد). تعيين ترم كل كتاب/مجلد شغال من هنا.',
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// ---------- AI Studio ----------

class _AiTab extends StatelessWidget {
  const _AiTab({required this.api});
  final Api api;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        const SectionHeader('استيراد AI Studio'),
        const Card(
          child: Padding(
            padding: EdgeInsets.all(RafiqTokens.s4),
            child: Text(
              'استيراد PDF/صور وتحويلها لدروس وأسئلة، ورفع كتاب وتقسيمه، ومسح الكاميرا — '
              'كلها محتاجة رافع ملفات وكاميرا داخل Flutter (file_picker/camera plugins) '
              'ومتحققش منها بحساب فعلي، فلسه ما اتنقلتش (موثّقة «لسه» في الجرد مع السبب). '
              'الـAPIs اللايف جاهزة (/api/ai/extract و/api/ai/analyze-book و/api/camera/scan) من غير أي تغيير باك إند.',
            ),
          ),
        ),
        const SizedBox(height: RafiqTokens.s4),
        GradientButton(
          label: 'افتح AI Studio في نسخة الويب',
          icon: Icons.open_in_browser_rounded,
          onPressed: () => openExternalUrl('${api.apiBase}/parent'),
        ),
      ],
    );
  }
}

// ---------- تقرير الأسبوع ----------

class _WeeklyTab extends StatelessWidget {
  const _WeeklyTab({required this.api, required this.childId});
  final Api api;
  final String? childId;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        const SectionHeader('تقرير الأسبوع'),
        if (childId != null)
          _GenericDataTab(
            title: 'بيانات الأسبوع',
            loader: () async =>
                [await api.getJson('/api/reports/weekly', {'childId': childId!})],
          ),
        const SizedBox(height: RafiqTokens.s4),
        GradientButton(
          label: 'صفحة طباعة التقرير الأسبوعي',
          icon: Icons.print_rounded,
          onPressed: () =>
              openExternalUrl('${api.apiBase}/parent/weekly-report-print'),
        ),
      ],
    );
  }
}

// ---------- الواجبات ----------

class _HomeworkTab extends StatefulWidget {
  const _HomeworkTab({super.key, required this.api, required this.childId});
  final Api api;
  final String? childId;

  @override
  State<_HomeworkTab> createState() => _HomeworkTabState();
}

class _HomeworkTabState extends State<_HomeworkTab> {
  List<Map<String, dynamic>> _items = [];
  List<Map<String, dynamic>> _photoQs = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final q = widget.childId == null ? null : {'childId': widget.childId!};
      final data = await widget.api.getJson('/api/homework', q);
      List<Map<String, dynamic>> pq = [];
      try {
        final pdata = await widget.api.getJson('/api/parent-quizzes/homework-photo');
        pq = parentListFrom(pdata, ['questions', 'items']);
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _items = parentListFrom(data, ['homework', 'items']);
        _photoQs = pq;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _check(String id) async {
    try {
      await widget.api.postJson2('/api/homework/$id/check', {});
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('اتم اعتماد/فحص الواجب')));
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('تعذر الاعتماد: $e')));
    }
  }

  Future<void> _approvePhoto(Map<String, dynamic> item) async {
    try {
      await widget.api.postJson2(
          '/api/parent-quizzes/homework-photo/approve', item);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('اتم اعتماد أسئلة صورة الواجب')));
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('تعذر الاعتماد: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          const SectionHeader('الواجبات — متابعة واعتماد'),
          if (_items.isEmpty)
            const Text('لا توجد واجبات مسجلة.')
          else
            for (final h in _items)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.assignment_rounded),
                  title: Text('${h['title'] ?? h['subject'] ?? 'واجب'}'),
                  subtitle: Text('${h['status'] ?? ''} · ${h['created_at'] ?? ''}'),
                  trailing: IconButton(
                    icon: const Icon(Icons.check_circle_outline_rounded),
                    tooltip: 'اعتماد/فحص',
                    onPressed: () => _check('${h['id']}'),
                  ),
                ),
              ),
          const SectionHeader('أسئلة من صورة الواجب (باعتماد ولي الأمر)'),
          if (_photoQs.isEmpty)
            const Text('لا توجد أسئلة صورة واجب منتظرة الاعتماد.')
          else
            for (final q in _photoQs)
              Card(
                child: ListTile(
                  title: Text('${q['question'] ?? q['text'] ?? 'سؤال'}'),
                  subtitle: Text('${q['answer'] ?? ''}'),
                  trailing: FilledButton.tonal(
                    onPressed: () => _approvePhoto(q),
                    child: const Text('اعتماد'),
                  ),
                ),
              ),
        ],
      ),
    );
  }
}

// ---------- اختبارات الأولاد ----------

class _QuizzesTab extends StatefulWidget {
  const _QuizzesTab({super.key, required this.api, required this.childId});
  final Api api;
  final String? childId;

  @override
  State<_QuizzesTab> createState() => _QuizzesTabState();
}

class _QuizzesTabState extends State<_QuizzesTab> {
  List<Map<String, dynamic>> _quizzes = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final q = widget.childId == null ? null : {'childId': widget.childId!};
      final data = await widget.api.getJson('/api/parent-quizzes', q);
      if (!mounted) return;
      setState(() {
        _quizzes = parentListFrom(data, ['quizzes']);
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _create() async {
    final title = TextEditingController();
    final question = TextEditingController();
    final answer = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('اختبار جديد'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: title, decoration: const InputDecoration(labelText: 'عنوان الاختبار')),
              TextField(controller: question, decoration: const InputDecoration(labelText: 'السؤال')),
              TextField(controller: answer, decoration: const InputDecoration(labelText: 'الإجابة الصحيحة')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('إنشاء')),
        ],
      ),
    );
    if (ok != true || title.text.trim().isEmpty) return;
    try {
      await widget.api.postJson2('/api/parent-quizzes', {
        'childId': widget.childId,
        'title': title.text.trim(),
        'questions': [
          {'question': question.text.trim(), 'answer': answer.text.trim(), 'type': 'text'},
        ],
      });
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('تعذر إنشاء الاختبار: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          Row(
            children: [
              const Expanded(child: SectionHeader('اختبارات الأولاد')),
              FilledButton.icon(
                onPressed: _create,
                icon: const Icon(Icons.add),
                label: const Text('جديد'),
              ),
            ],
          ),
          if (_quizzes.isEmpty)
            const Text('لا توجد اختبارات من ولي الأمر بعد.')
          else
            for (final q in _quizzes)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.quiz_rounded),
                  title: Text('${q['title'] ?? 'اختبار'}'),
                  subtitle: Text(
                      'النتيجة: ${q['score'] ?? '—'} · ${q['status'] ?? ''}'),
                  trailing: IconButton(
                    icon: const Icon(Icons.print_rounded),
                    tooltip: 'طباعة',
                    onPressed: () => openExternalUrl(
                        '${widget.api.apiBase}/quizzes/print/${q['id']}'),
                  ),
                ),
              ),
        ],
      ),
    );
  }
}

// ---------- إدارة الأطفال ----------

class _ChildrenTab extends StatefulWidget {
  const _ChildrenTab({required this.api, required this.onChanged});
  final Api api;
  final VoidCallback onChanged;

  @override
  State<_ChildrenTab> createState() => _ChildrenTabState();
}

class _ChildrenTabState extends State<_ChildrenTab> {
  List<Map<String, dynamic>> _kids = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await widget.api.parentChildren();
      if (!mounted) return;
      setState(() {
        _kids = parentListFrom(data, ['children']);
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _edit(Map<String, dynamic>? child) async {
    final name = TextEditingController(text: child?['name']?.toString() ?? '');
    final grade = TextEditingController(text: child?['grade_level']?.toString() ?? '');
    final birth = TextEditingController(text: child?['birth_date']?.toString() ?? '');
    var gender = child?['gender']?.toString();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text(child == null ? 'إضافة طفل' : 'تعديل الطفل'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: name, decoration: const InputDecoration(labelText: 'الاسم')),
                TextField(controller: grade, decoration: const InputDecoration(labelText: 'الصف (grade_level)')),
                DropdownButtonFormField<String>(
                  initialValue: gender == 'boy' || gender == 'girl' ? gender : null,
                  decoration: const InputDecoration(labelText: 'النوع'),
                  items: const [
                    DropdownMenuItem(value: 'boy', child: Text('ولد')),
                    DropdownMenuItem(value: 'girl', child: Text('بنت')),
                  ],
                  onChanged: (v) => setLocal(() => gender = v),
                ),
                TextField(
                  controller: birth,
                  decoration: const InputDecoration(labelText: 'تاريخ الميلاد (YYYY-MM-DD)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('حفظ')),
          ],
        ),
      ),
    );
    if (ok != true || name.text.trim().isEmpty) return;
    final body = <String, dynamic>{
      'name': name.text.trim(),
      'grade_level': grade.text.trim(),
      'gender': gender,
      'birth_date': birth.text.trim().isEmpty ? null : birth.text.trim(),
    };
    try {
      if (child == null) {
        await widget.api.postJson2('/api/children', body);
      } else {
        await widget.api.patchJson2('/api/children/${child['id']}', body);
      }
      await _load();
      widget.onChanged();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('تعذر الحفظ: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        Row(
          children: [
            const Expanded(child: SectionHeader('إدارة الأطفال')),
            FilledButton.icon(
              onPressed: () => _edit(null),
              icon: const Icon(Icons.add),
              label: const Text('إضافة طفل'),
            ),
          ],
        ),
        for (final c in _kids)
          Card(
            child: ListTile(
              leading: const Icon(Icons.child_care_rounded),
              title: Text('${c['name'] ?? ''}'),
              subtitle: Text(
                  'الصف: ${c['grade_level'] ?? '—'} · النوع: ${c['gender'] ?? '—'} · الميلاد: ${c['birth_date'] ?? '—'}'),
              trailing: IconButton(
                icon: const Icon(Icons.edit_rounded),
                onPressed: () => _edit(c),
              ),
            ),
          ),
        const Card(
          child: Padding(
            padding: EdgeInsets.all(RafiqTokens.s4),
            child: Text(
              'محرر «شخصية الطفل في الساحة» موجود عند الطفل نفسه في إعداداته (اتنقل في دفعة سابقة)، '
              'وولي الأمر يقدر يعدّل الاسم/الصف/النوع/تاريخ الميلاد من هنا بنفس API الويب.',
            ),
          ),
        ),
      ],
    );
  }
}

// ---------- الإعدادات والنسخ الاحتياطي ----------

class _SettingsTab extends StatefulWidget {
  const _SettingsTab({required this.api, required this.parentState});
  final Api api;
  final Map<String, dynamic> parentState;

  @override
  State<_SettingsTab> createState() => _SettingsTabState();
}

class _SettingsTabState extends State<_SettingsTab> {
  late String _accent = widget.parentState['ttsAccent']?.toString() ?? 'en-US';

  Future<void> _saveAccent(String v) async {
    setState(() => _accent = v);
    try {
      await widget.api.patchJson2('/api/settings', {'ttsAccent': v});
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('اتحفظت لكنة نطق الإنجليزية')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('تعذر الحفظ: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        const SectionHeader('الإعدادات والنسخ الاحتياطي'),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('لكنة نطق الإنجليزية',
                    style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: RafiqTokens.s2),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'en-US', label: Text('أمريكية en-US')),
                    ButtonSegment(value: 'en-GB', label: Text('بريطانية en-GB')),
                  ],
                  selected: {_accent},
                  onSelectionChanged: (s) => _saveAccent(s.first),
                ),
                const Text('النطق الإنجليزي هو الاستثناء الوحيد من صوت Phonon العربي.'),
              ],
            ),
          ),
        ),
        Card(
          child: ListTile(
            leading: const Icon(Icons.backup_rounded),
            title: const Text('تنزيل نسخة احتياطية'),
            subtitle: const Text('نفس ملف /api/backup في الويب'),
            trailing: const Icon(Icons.download_rounded),
            onTap: () => openExternalUrl('${widget.api.apiBase}/api/backup'),
          ),
        ),
        _GenericDataTab(
          title: 'أجهزة Push المسجلة',
          loader: () async {
            try {
              return [await widget.api.getJson('/api/push')];
            } catch (_) {
              return [
                {'ملحوظة': 'لا توجد أجهزة Push ظاهرة من هذا المسار حاليًا'}
              ];
            }
          },
        ),
      ],
    );
  }
}

// ---------- المزيد (كروت ولي الأمر الإضافية) ----------

class _MoreTab extends StatelessWidget {
  const _MoreTab({super.key, required this.api, required this.childId});
  final Api api;
  final String? childId;

  @override
  Widget build(BuildContext context) {
    final sections = <(String, String)>[
      ('شهادات الأولاد', '/api/parent/certificates'),
      ('اختبارات تجريبية', '/api/parent/mock-exams'),
      ('Next Ten', '/api/parent/next-ten'),
      ('Ten More', '/api/parent/ten-more'),
      ('خطة إجازة نص السنة', '/api/parent/midyear-break'),
      ('كلمات اليوم', '/api/parent/words-of-the-day'),
      ('مسابقة الإخوات', '/api/parent/sibling-competition'),
      ('فصلي عند ولي الأمر', '/api/parent/classes'),
      ('تقرير جدول الضرب', '/api/times-tables/report'),
    ];
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        const SectionHeader('كروت ولي الأمر الإضافية'),
        for (final s in sections)
          Card(
            child: ListTile(
              leading: const Icon(Icons.widgets_rounded),
              title: Text(s.$1),
              trailing: const Icon(Icons.chevron_left_rounded),
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => Scaffold(
                    appBar: AppBar(title: Text(s.$1)),
                    body: _GenericDataTab(
                      title: s.$1,
                      loader: () async => [
                        await api.getJson(s.$2,
                            childId == null ? null : {'childId': childId!}),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

// ---------- بلاغات المحتوى (مالك) ----------

class _ReportsTab extends StatefulWidget {
  const _ReportsTab({required this.api});
  final Api api;

  @override
  State<_ReportsTab> createState() => _ReportsTabState();
}

class _ReportsTabState extends State<_ReportsTab> {
  List<Map<String, dynamic>> _reports = [];
  Map<String, dynamic>? _verify;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await widget.api.getJson('/api/content-reports');
      Map<String, dynamic>? v;
      try {
        v = await widget.api.getJson('/api/verify/report');
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _reports = parentListFrom(data, ['reports']);
        _verify = v;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          const SectionHeader('بلاغات الأخطاء/المحتوى (مالك)'),
          if (_verify != null) _DataCard(title: 'تقرير التحقق من المحتوى', data: _verify),
          if (_reports.isEmpty)
            const Text('لا توجد بلاغات.')
          else
            for (final r in _reports)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.report_rounded),
                  title: Text('${r['type'] ?? r['reason'] ?? 'بلاغ'}'),
                  subtitle: Text('${r['details'] ?? r['message'] ?? ''} · ${r['status'] ?? ''}'),
                ),
              ),
        ],
      ),
    );
  }
}

// ---------- إدارة المستخدمين + تقرير المالك (مالك) ----------

class _AdminTab extends StatelessWidget {
  const _AdminTab({required this.api});
  final Api api;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        const SectionHeader('إدارة المستخدمين/أولياء الأمور (مالك)'),
        _GenericDataTab(
          title: 'أولياء الأمور',
          loader: () async => [await api.getJson('/api/admin/parents')],
        ),
        const SectionHeader('تقرير المالك الأسبوعي'),
        _GenericDataTab(
          title: 'التقرير الأسبوعي',
          loader: () async => [await api.getJson('/api/owner/weekly-report')],
        ),
      ],
    );
  }
}
