import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets.dart';
import 'progress.dart' show fmtScore;

/// تبويب «تحدي اليوم»: تحديات العيلة اليومية التنافسية من
/// `/api/learn/challenges` — التحدي الحالي وحالته، ولوحة «نقاط تحدي
/// اليوم» (أسبوعية وتراكمية) بتسمية منفصلة صريحة عن «نتيجة الأسبوع /100»
/// اللي بتظهر في لوحة الترتيب من نفس الرد.
class ChallengesTab extends StatefulWidget {
  const ChallengesTab({super.key, required this.api});

  final Api api;

  @override
  State<ChallengesTab> createState() => _ChallengesTabState();
}

class _ChallengesTabState extends State<ChallengesTab> {
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.api.challengesHub();
  }

  void _reload() => setState(() => _future = widget.api.challengesHub());

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: const [
                SkeletonCard(height: 110),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
              ],
            );
          }
          if (snap.hasError) {
            final err = snap.error;
            final noFamily =
                err is ApiException && err.statusCode == 404;
            return EmptyState(
              icon: noFamily
                  ? Icons.family_restroom_rounded
                  : Icons.cloud_off_rounded,
              title: noFamily
                  ? 'تحدي اليوم بيتلعب مع العيلة'
                  : 'تعذر تحميل تحدي اليوم',
              subtitle: noFamily
                  ? 'حسابك مش مربوط بعيلة لسه، فمفيش تحدي يومي'
                  : 'تأكد من الاتصال وحاول مرة أخرى',
              actionLabel: 'إعادة المحاولة',
              onAction: _reload,
            );
          }
          final hub = snap.data!;
          final challenges = (hub['challenges'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          final board = (hub['leaderboard'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          final isFriday = hub['is_friday'] == true;
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: [
                Text('تحدي اليوم',
                    style: Theme.of(context).textTheme.headlineMedium),
                Text(
                  isFriday
                      ? 'النهارده الجمعة — إجازة، مفيش تحدي. بنرجع بكرة!'
                      : 'تحدي سريع ضد إخواتك كل يوم — خلصه قبل ما اليوم يخلص',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: Theme.of(context)
                            .colorScheme
                            .onSurface
                            .withOpacity(0.65),
                      ),
                ),
                const SizedBox(height: RafiqTokens.s4),
                if (challenges.isEmpty)
                  const EmptyState(
                    icon: Icons.emoji_events_outlined,
                    title: 'مفيش تحدي النهارده',
                    subtitle: 'ارجع بكرة وهتلاقي تحدي جديد جاهز',
                  )
                else
                  for (final c in challenges) _challengeCard(context, c),
                if (board.isNotEmpty) ...[
                  const SectionHeader('نقاط تحدي اليوم'),
                  Text(
                    'دي نقاط التحديات اليومية بس — غير «نتيجة الأسبوع من ١٠٠» اللي في ترتيب العيلة تحت',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: Theme.of(context)
                              .colorScheme
                              .onSurface
                              .withOpacity(0.6),
                        ),
                  ),
                  const SizedBox(height: RafiqTokens.s3),
                  for (final row in board) _boardRow(context, row, hub['me']),
                ],
                const SizedBox(height: RafiqTokens.s8),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _challengeCard(BuildContext context, Map<String, dynamic> c) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final status = c['my_status']?.toString() ?? 'new';
    final kind = c['kind']?.toString() ?? 'grade';
    final board = (c['board'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    final myRow = board.where((r) => r['done'] == true).length;
    return Container(
      margin: const EdgeInsets.only(bottom: RafiqTokens.s3),
      padding: const EdgeInsets.all(RafiqTokens.s5),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  gradient: kind == 'times'
                      ? RafiqTokens.sunGradient
                      : RafiqTokens.tealGradient,
                  borderRadius: BorderRadius.circular(RafiqTokens.rSm + 2),
                ),
                child: Icon(
                  kind == 'times'
                      ? Icons.timer_rounded
                      : Icons.quiz_rounded,
                  color: RafiqTokens.inkLight,
                  size: 26,
                ),
              ),
              const SizedBox(width: RafiqTokens.s3),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(c['title']?.toString() ?? 'تحدي',
                        style: theme.textTheme.titleLarge),
                    Text(
                      kind == 'times'
                          ? '${c['size'] ?? 30} مسألة ضرب في ${c['seconds'] ?? 90} ثانية'
                          : '${c['size'] ?? 10} أسئلة من مواد صفك',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withOpacity(0.6),
                      ),
                    ),
                  ],
                ),
              ),
              SoftChip(
                label: status == 'done'
                    ? 'اتلعب النهاردة ✓'
                    : status == 'started'
                        ? 'بدأته — كمّل'
                        : 'جديد',
                color: status == 'done'
                    ? RafiqTokens.success
                    : RafiqTokens.terracotta,
                icon: status == 'done'
                    ? Icons.check_circle_rounded
                    : Icons.play_circle_rounded,
              ),
            ],
          ),
          if (board.isNotEmpty) ...[
            const SizedBox(height: RafiqTokens.s3),
            Wrap(
              spacing: RafiqTokens.s2,
              runSpacing: RafiqTokens.s2,
              children: [
                for (final r in board)
                  SoftChip(
                    label: r['done'] == true
                        ? '${r['name']} — ${r['points'] ?? 0} نقطة'
                        : '${r['name']} — لسه ما لعبش',
                    color: r['done'] == true
                        ? RafiqTokens.teal
                        : RafiqTokens.marigold,
                  ),
              ],
            ),
            if (myRow > 0) const SizedBox.shrink(),
          ],
          const SizedBox(height: RafiqTokens.s4),
          if (c['eligible'] != true)
            Text(
              'ده تحدي صف تاني — بيظهر لإخواتك بس',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurface.withOpacity(0.6),
              ),
            )
          else if (status != 'done')
            GradientButton(
              label: status == 'started' ? 'كمّل التحدي' : 'ابدأ التحدي',
              icon: Icons.play_arrow_rounded,
              gradient: RafiqTokens.tealGradient,
              onPressed: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => ChallengeSessionScreen(
                      api: widget.api,
                      challenge: c,
                    ),
                  ),
                );
                _reload();
              },
            )
          else
            Text(
              'لعبت تحدي النهارده خلاص — نتيجة إخواتك بتظهر هنا أول ما يلعبوا',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurface.withOpacity(0.6),
              ),
            ),
        ],
      ),
    );
  }

  Widget _boardRow(
      BuildContext context, Map<String, dynamic> row, Object? meId) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final isMe = row['id']?.toString() == meId?.toString();
    return Container(
      margin: const EdgeInsets.only(bottom: RafiqTokens.s2),
      padding: const EdgeInsets.all(RafiqTokens.s3),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
        border: isMe
            ? Border.all(color: RafiqTokens.teal, width: 1.5)
            : null,
      ),
      child: Row(
        children: [
          CircleAvatar(
            backgroundColor: RafiqTokens.sunGradient.colors.first
                .withOpacity(0.25),
            child: Text(row['avatar']?.toString() ?? '⭐'),
          ),
          const SizedBox(width: RafiqTokens.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${row['name'] ?? ''}${isMe ? ' (أنت)' : ''}',
                  style: theme.textTheme.titleSmall,
                ),
                Text(
                  'نتيجة الأسبوع: ${fmtScore((row['week_result'] as num?) ?? 0)} من ١٠٠',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurface.withOpacity(0.6),
                  ),
                ),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              SoftChip(
                label: 'الأسبوع ده: ${row['week_points'] ?? 0}',
                color: RafiqTokens.terracotta,
              ),
              const SizedBox(height: 4),
              Text(
                'من الأول: ${row['total_points'] ?? 0} • فوز: ${row['wins'] ?? 0}',
                style: theme.textTheme.bodySmall?.copyWith(fontSize: 11),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------

/// جلسة تحدي واحد: grade (أسئلة بفحص فوري خادمي وحفظ أول إجابة) أو
/// times (حقائق ضرب بوقت خادمي). التصحيح والنقاط والـXP من السيرفر
/// في رد الـsubmit بس.
class ChallengeSessionScreen extends StatefulWidget {
  const ChallengeSessionScreen({
    super.key,
    required this.api,
    required this.challenge,
  });

  final Api api;
  final Map<String, dynamic> challenge;

  @override
  State<ChallengeSessionScreen> createState() =>
      _ChallengeSessionScreenState();
}

class _ChallengeSessionScreenState extends State<ChallengeSessionScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _session = {};
  int _index = 0;
  // grade state
  final Map<String, String> _answers = {};
  final Map<String, bool> _checked = {};
  String? _selected;
  final TextEditingController _fillCtrl = TextEditingController();
  bool _busy = false;
  // times state
  final List<Map<String, dynamic>> _factAnswers = [];
  final TextEditingController _factCtrl = TextEditingController();
  Timer? _timer;
  int _secondsLeft = 0;
  // result
  Map<String, dynamic>? _result;

  String get _id => widget.challenge['id'].toString();
  bool get _isTimes => widget.challenge['kind']?.toString() == 'times';
  List<Map<String, dynamic>> get _questions =>
      (_session['questions'] as List? ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
  List<Map<String, dynamic>> get _facts => (_session['facts'] as List? ?? [])
      .whereType<Map>()
      .map((e) => Map<String, dynamic>.from(e))
      .toList();

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _fillCtrl.dispose();
    _factCtrl.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    try {
      final s = await widget.api.challengeCall(_id);
      if (!mounted) return;
      setState(() {
        _session = s;
        _loading = false;
      });
      if (_isTimes) {
        final saved = (s['saved_answers'] as List? ?? [])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
        _factAnswers.addAll(saved);
        _secondsLeft = (s['seconds_left'] as num?)?.toInt() ??
            (s['seconds'] as num?)?.toInt() ??
            90;
        _tickTimer();
      } else {
        final saved = s['saved_answers'];
        if (saved is Map) {
          // الإجابات المحفوظة مقفولة (أول إجابة بتتقفل خادميًا)، بس
          // صحتها مش معروفة هنا — بتظهر في نتيجة التسليم بس.
          saved.forEach((k, v) {
            _answers[k.toString()] = v.toString();
          });
        }
        _syncCurrent();
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e is ApiException
            ? (e.message ?? 'تعذر بدء التحدي')
            : 'تعذر بدء التحدي';
      });
    }
  }

  void _tickTimer() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() => _secondsLeft--);
      if (_secondsLeft <= 0) {
        _timer?.cancel();
        _submit();
      }
    });
  }

  void _syncCurrent() {
    final qs = _questions;
    if (qs.isEmpty || _index >= qs.length) return;
    final q = qs[_index];
    _selected = _answers[q['id'].toString()];
    _fillCtrl.text = _selected ?? '';
  }

  Future<void> _checkGrade(String answer) async {
    final q = _questions[_index];
    final qid = q['id'].toString();
    if (_checked[qid] == true || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await widget.api.challengeCall(_id, {
        'action': 'check',
        'questionId': qid,
        'answer': answer,
      });
      if (!mounted) return;
      setState(() {
        _answers[qid] = answer;
        _checked[qid] = res['correct'] == true;
        _selected = answer;
        _busy = false;
      });
      HapticFeedback.lightImpact();
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      _snack('$e');
    }
  }

  Future<void> _saveFill() async {
    final q = _questions[_index];
    final qid = q['id'].toString();
    final v = _fillCtrl.text.trim();
    if (v.isEmpty) return;
    _answers[qid] = v;
    try {
      await widget.api.challengeCall(_id, {
        'action': 'save',
        'answers': {qid: v},
      });
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted) _snack('$e');
    }
  }

  Future<void> _submit() async {
    if (_busy || _result != null) return;
    setState(() => _busy = true);
    try {
      final body = _isTimes
          ? {'action': 'submit', 'answers': _factAnswers}
          : {'action': 'submit', 'answers': _answers};
      final res = await widget.api.challengeCall(_id, body);
      if (!mounted) return;
      _timer?.cancel();
      setState(() {
        _result = res;
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      _snack('$e');
    }
  }

  void _snack(String msg) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(msg)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.challenge['title']?.toString() ?? 'تحدي اليوم'),
        actions: [
          if (!_loading && _result == null)
            TextButton(
              onPressed: _busy ? null : _submit,
              child: const Text('إنهاء وتسليم'),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? EmptyState(
                  icon: Icons.event_busy_rounded,
                  title: _error!,
                  subtitle: 'ارجع وحاول تاني، أو افتح التحدي من أول وجديد',
                  actionLabel: 'رجوع',
                  onAction: () => Navigator.of(context).pop(),
                )
              : _result != null
                  ? _resultView(context)
                  : _isTimes
                      ? _timesView(context)
                      : _gradeView(context),
    );
  }

  Widget _gradeView(BuildContext context) {
    final theme = Theme.of(context);
    final qs = _questions;
    if (qs.isEmpty) {
      return const EmptyState(
        icon: Icons.quiz_outlined,
        title: 'مفيش أسئلة في التحدي ده',
      );
    }
    final q = qs[_index];
    final qid = q['id'].toString();
    final options = (q['options'] as List? ?? []).map((e) => '$e').toList();
    final isFill = options.isEmpty;
    final locked = _answers.containsKey(qid);
    final wasRight = _checked.containsKey(qid) ? _checked[qid] : null;
    final resumed = (_session['resumed_answered'] as num?)?.toInt() ?? 0;
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      children: [
        if (resumed > 0 && _index == 0)
          Container(
            padding: const EdgeInsets.all(RafiqTokens.s3),
            margin: const EdgeInsets.only(bottom: RafiqTokens.s3),
            decoration: BoxDecoration(
              color: RafiqTokens.marigold.withOpacity(0.14),
              borderRadius: BorderRadius.circular(RafiqTokens.rMd),
            ),
            child: Text(
              'إنت بتكمّل من اللي وقفت عنده — جاوبت $resumed سؤال قبل كده وإجاباتهم محفوظة ومقفولة',
              style: theme.textTheme.bodyMedium,
            ),
          ),
        Row(
          children: [
            SoftChip(
              label: 'سؤال ${_index + 1} / ${qs.length}',
              color: RafiqTokens.teal,
              icon: Icons.quiz_rounded,
            ),
            const Spacer(),
            SoftChip(
              label: 'جاوبت ${_answers.length} من ${qs.length}',
              color: RafiqTokens.cobalt,
            ),
          ],
        ),
        const SizedBox(height: RafiqTokens.s4),
        ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(
            value: qs.isEmpty ? 0 : (_index + 1) / qs.length,
            minHeight: 8,
            backgroundColor: RafiqTokens.teal.withOpacity(0.13),
            valueColor: const AlwaysStoppedAnimation(RafiqTokens.teal),
          ),
        ),
        const SizedBox(height: RafiqTokens.s5),
        Text(q['prompt']?.toString() ?? '',
            style: theme.textTheme.headlineSmall),
        const SizedBox(height: RafiqTokens.s5),
        if (isFill)
          TextField(
            controller: _fillCtrl,
            enabled: !locked,
            decoration: const InputDecoration(
              hintText: 'اكتب إجابتك هنا',
            ),
            onSubmitted: (_) => _saveFill(),
          )
        else
          for (final opt in options)
            Padding(
              padding: const EdgeInsets.only(bottom: RafiqTokens.s3),
              child: _optionTile(context, opt, qid),
            ),
        if (locked)
          Container(
            padding: const EdgeInsets.all(RafiqTokens.s3),
            decoration: BoxDecoration(
              color: (wasRight == false
                      ? RafiqTokens.danger
                      : RafiqTokens.success)
                  .withOpacity(0.1),
              borderRadius: BorderRadius.circular(RafiqTokens.rMd),
            ),
            child: Text(
              wasRight == null
                  ? 'إجابتك اتحفظت — الصح والشرح بيظهروا في النتيجة بعد التسليم'
                  : wasRight
                      ? 'صح ✓ إجابتك اتقفلت — الشرح بيظهر في النتيجة بعد التسليم'
                      : 'إجابتك اتقفلت — الصح والشرح بيظهروا في النتيجة بعد التسليم',
              style: theme.textTheme.bodyMedium,
            ),
          ),
        const SizedBox(height: RafiqTokens.s5),
        Row(
          children: [
            if (_index > 0)
              OutlinedButton.icon(
                onPressed: () => setState(() {
                  _index--;
                  _syncCurrent();
                }),
                icon: const Icon(Icons.arrow_back_rounded),
                label: const Text('السابق'),
              ),
            const Spacer(),
            if (isFill && !locked)
              GradientButton(
                label: 'حفظ الإجابة',
                busy: _busy,
                onPressed: _saveFill,
                gradient: RafiqTokens.tealGradient,
              )
            else if (_index < qs.length - 1)
              GradientButton(
                label: 'التالي',
                icon: Icons.arrow_forward_rounded,
                onPressed: () => setState(() {
                  _index++;
                  _syncCurrent();
                }),
                gradient: RafiqTokens.tealGradient,
              )
            else
              GradientButton(
                label: 'إنهاء وتسليم',
                icon: Icons.send_rounded,
                busy: _busy,
                onPressed: _submit,
              ),
          ],
        ),
      ],
    );
  }

  Widget _optionTile(BuildContext context, String opt, String qid) {
    final theme = Theme.of(context);
    final selected = _selected == opt;
    final locked = _answers.containsKey(qid);
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      decoration: BoxDecoration(
        color: selected
            ? RafiqTokens.teal.withOpacity(0.12)
            : theme.brightness == Brightness.dark
                ? RafiqTokens.surface2Dark
                : RafiqTokens.surface2Light,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        border: Border.all(
          color: selected ? RafiqTokens.teal : Colors.transparent,
          width: selected ? 2 : 1,
        ),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rMd),
          onTap: locked || _busy ? null : () => _checkGrade(opt),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: RafiqTokens.s4,
              vertical: RafiqTokens.s4,
            ),
            child: Row(
              children: [
                Expanded(
                  child: Text(opt, style: theme.textTheme.bodyLarge),
                ),
                if (selected)
                  const Icon(Icons.check_circle_rounded,
                      color: RafiqTokens.teal),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _timesView(BuildContext context) {
    final theme = Theme.of(context);
    final facts = _facts;
    final idx = _factAnswers.length;
    if (idx >= facts.length) {
      return Center(
        child: GradientButton(
          label: 'إنهاء وتسليم',
          busy: _busy,
          onPressed: _submit,
        ),
      );
    }
    final f = facts[idx];
    final mm = (_secondsLeft ~/ 60).toString();
    final ss = (_secondsLeft % 60).toString().padLeft(2, '0');
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      children: [
        Row(
          children: [
            SoftChip(
              label: '⏱ $mm:$ss',
              color: _secondsLeft <= 15
                  ? RafiqTokens.danger
                  : RafiqTokens.terracotta,
            ),
            const Spacer(),
            SoftChip(
              label: 'جاوبت $idx من ${facts.length}',
              color: RafiqTokens.cobalt,
            ),
          ],
        ),
        const SizedBox(height: RafiqTokens.s8),
        Center(
          child: Text(
            '${f['a']} × ${f['b']} = ؟',
            style: theme.textTheme.displaySmall,
            textDirection: TextDirection.ltr,
          ),
        ),
        const SizedBox(height: RafiqTokens.s6),
        TextField(
          controller: _factCtrl,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          textAlign: TextAlign.center,
          style: theme.textTheme.headlineMedium,
          decoration: const InputDecoration(hintText: 'الناتج'),
          autofocus: true,
          onSubmitted: (_) => _answerFact(),
        ),
        const SizedBox(height: RafiqTokens.s5),
        GradientButton(
          label: 'التالي',
          icon: Icons.arrow_forward_rounded,
          onPressed: _answerFact,
          gradient: RafiqTokens.sunGradient,
        ),
      ],
    );
  }

  Future<void> _answerFact() async {
    final facts = _facts;
    final idx = _factAnswers.length;
    if (idx >= facts.length) return;
    final v = int.tryParse(_factCtrl.text.trim());
    if (v == null) return;
    final f = facts[idx];
    setState(() {
      _factAnswers.add({'a': f['a'], 'b': f['b'], 'given': v});
      _factCtrl.clear();
    });
    // حفظ تقدم متسلسل (prefix) — فشل الحفظ مش بيوقف اللعب.
    try {
      await widget.api.challengeCall(_id, {
        'action': 'save',
        'answers': _factAnswers,
      });
    } catch (_) {}
    if (_factAnswers.length >= facts.length) _submit();
  }

  Widget _resultView(BuildContext context) {
    final theme = Theme.of(context);
    final r = _result!;
    final details = (r['details'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s5),
      children: [
        Center(
          child: Column(
            children: [
              Container(
                width: 104,
                height: 104,
                decoration: const BoxDecoration(
                  gradient: RafiqTokens.sunGradient,
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.emoji_events_rounded,
                    color: RafiqTokens.inkLight, size: 50),
              ),
              const SizedBox(height: RafiqTokens.s4),
              Text('خلصت التحدي!', style: theme.textTheme.headlineMedium),
              const SizedBox(height: RafiqTokens.s2),
              Wrap(
                spacing: RafiqTokens.s2,
                runSpacing: RafiqTokens.s2,
                alignment: WrapAlignment.center,
                children: [
                  SoftChip(
                    label: 'النتيجة ${r['score']}/${r['total']}',
                    color: RafiqTokens.teal,
                    icon: Icons.check_circle_rounded,
                  ),
                  SoftChip(
                    label: 'نقاط تحدي اليوم: ${r['points'] ?? 0}',
                    color: RafiqTokens.terracotta,
                    icon: Icons.star_rounded,
                  ),
                  if (r['xp'] != null)
                    SoftChip(
                      label: '+${r['xp']} XP',
                      color: RafiqTokens.marigold,
                      icon: Icons.bolt_rounded,
                    ),
                ],
              ),
            ],
          ),
        ),
        if (details.isNotEmpty) ...[
          const SectionHeader('مراجعة إجاباتك'),
          for (final d in details) _detailTile(context, d),
        ],
        const SizedBox(height: RafiqTokens.s6),
        GradientButton(
          label: 'رجوع للتحديات',
          onPressed: () => Navigator.of(context).pop(),
        ),
        const SizedBox(height: RafiqTokens.s8),
      ],
    );
  }

  Widget _detailTile(BuildContext context, Map<String, dynamic> d) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final isTimes = d.containsKey('a');
    final ok = isTimes
        ? (d['given']?.toString() == d['answer']?.toString())
        : d['ok'] == true;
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
          Icon(
            ok ? Icons.check_circle_rounded : Icons.cancel_rounded,
            color: ok ? RafiqTokens.success : RafiqTokens.danger,
          ),
          const SizedBox(width: RafiqTokens.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isTimes
                      ? '${d['a']} × ${d['b']} = ${d['answer']}'
                      : d['prompt']?.toString() ?? '',
                  style: theme.textTheme.titleSmall,
                ),
                Text(
                  isTimes
                      ? 'إجابتك: ${d['given'] ?? '—'}'
                      : 'إجابتك: ${d['given'] ?? '—'} • الصح: ${d['correct_answer'] ?? ''}',
                  style: theme.textTheme.bodySmall,
                ),
                if ((d['explanation_ar']?.toString() ?? '').isNotEmpty)
                  Text(
                    d['explanation_ar'].toString(),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurface.withOpacity(0.6),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
