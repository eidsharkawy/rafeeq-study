import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../batch2_logic.dart';
import '../open_url.dart';
import '../theme.dart';
import 'batch2_common.dart';

/// اختبارات ولي الأمر من ناحية الطالب (/quizzes + /quizzes/[id]) على
/// `/api/quizzes/mine` و`/api/quizzes/<assignmentId>` اللايف.
/// أسئلة صورة الواجب المعتمدة من ولي الأمر بتوصل هنا كاختبارات عادية
/// (بتتولد من `/api/parent-quizzes/homework-photo/approve`) فبتتحل بنفس
/// الشاشات دي — مفيش مسار طالب منفصل لها في الويب أصلًا.

class StudentQuizzesScreen extends StatefulWidget {
  const StudentQuizzesScreen({super.key, required this.api});
  final Api api;

  @override
  State<StudentQuizzesScreen> createState() => _StudentQuizzesScreenState();
}

class _StudentQuizzesScreenState extends State<StudentQuizzesScreen> {
  Map<String, dynamic>? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _data = null;
      _error = null;
    });
    try {
      final d = await widget.api.getJson('/api/quizzes/mine');
      if (!mounted) return;
      setState(() => _data = d);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Widget _row(Map<String, dynamic> q) {
    final done = q['status'] == 'done';
    final pct = asInt(q['pct']);
    return Card(
      child: ListTile(
        title: Text(q['title']?.toString() ?? ''),
        subtitle: Text(
            '${q['subject_name'] ?? ''} • ${asInt(q['total'])} سؤال${q['time_limit_sec'] != null ? ' • ${(asInt(q['time_limit_sec']) / 60).round()} دقيقة' : ''}${!done && q['due_at'] != null ? (q['overdue'] == true ? ' • فات الموعد' : ' • لحد ${q['due_at'].toString().substring(0, 10)}') : ''}${done && q['late'] == true ? ' • اتسلّم متأخر' : ''}${done && asInt(q['attempts_count']) > 1 ? ' • ${asInt(q['attempts_count'])} محاولات' : ''}'),
        trailing: done
            ? Text('${asInt(q['score'])}/${asInt(q['total'])} ($pct%)',
                style: TextStyle(
                    fontWeight: FontWeight.w900,
                    color: Color(examGradeForPct(pct).colorHex)))
            : FilledButton(
                onPressed: () => _open(q),
                child: Text(q['status'] == 'started' ? 'كمّل' : 'ابدأ'),
              ),
        onTap: done ? () => _open(q) : null,
      ),
    );
  }

  Future<void> _open(Map<String, dynamic> q) async {
    await Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => StudentQuizScreen(
            api: widget.api, assignmentId: q['assignment_id'].toString())));
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final pending = asMapList(_data?['pending']);
    final done = asMapList(_data?['done']);
    return Scaffold(
      appBar: AppBar(title: const Text('اختبارات من ولي الأمر')),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : _data == null
              ? const B2Loading()
              : ListView(
                  padding: const EdgeInsets.all(RafiqTokens.s4),
                  children: [
                    Text('مستنياك (${pending.length})',
                        style: const TextStyle(fontWeight: FontWeight.w800)),
                    const SizedBox(height: RafiqTokens.s2),
                    if (pending.isEmpty)
                      const B2Card(child: Text('مفيش اختبارات مستنياك دلوقتي 🎉')),
                    for (final q in pending) _row(q),
                    if (done.isNotEmpty) ...[
                      const SizedBox(height: RafiqTokens.s5),
                      const Text('اللي خلّصتها',
                          style: TextStyle(fontWeight: FontWeight.w800)),
                      const SizedBox(height: RafiqTokens.s2),
                      for (final q in done) _row(q),
                    ],
                  ],
                ),
    );
  }
}

// ---------------------------------------------------------------------------

class StudentQuizScreen extends StatefulWidget {
  const StudentQuizScreen(
      {super.key, required this.api, required this.assignmentId});
  final Api api;
  final String assignmentId;

  @override
  State<StudentQuizScreen> createState() => _StudentQuizScreenState();
}

class _StudentQuizScreenState extends State<StudentQuizScreen> {
  Map<String, dynamic>? _a;
  String? _error;
  bool _busy = false;
  String _actionError = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await widget.api.getJson('/api/quizzes/${widget.assignmentId}');
      if (!mounted) return;
      setState(() => _a = asMap(d['assignment']));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<void> _action(String action) async {
    setState(() {
      _busy = true;
      _actionError = '';
    });
    try {
      final d = await widget.api.postJson2(
          '/api/quizzes/${widget.assignmentId}', {'action': action});
      if (!mounted) return;
      setState(() {
        _a = asMap(d['assignment']);
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _actionError = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = _a;
    return Scaffold(
      appBar: AppBar(title: const Text('اختبار من ولي الأمر')),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : a == null
              ? const B2Loading()
              : a['status'] == 'done'
                  ? _ResultView(a: a, busy: _busy, error: _actionError, onRetake: () => _action('retake'))
                  : a['status'] == 'started'
                      ? _RunnerView(
                          key: ValueKey(
                              '${a['assignment_id']}-${asInt(a['attempt_no'])}'),
                          api: widget.api,
                          a: a,
                          onDone: (next) => setState(() => _a = next),
                        )
                      : _IntroView(a: a, busy: _busy, error: _actionError, onStart: () => _action('start')),
    );
  }
}

class _IntroView extends StatelessWidget {
  const _IntroView(
      {required this.a, required this.busy, required this.error, required this.onStart});
  final Map<String, dynamic> a;
  final bool busy;
  final String error;
  final VoidCallback onStart;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        B2Card(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(a['title']?.toString() ?? '',
                  style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: RafiqTokens.s3),
              Wrap(spacing: 8, runSpacing: 8, children: [
                Chip(label: Text(a['subject_name']?.toString() ?? '')),
                Chip(label: Text('${asInt(a['total'])} سؤال')),
                Chip(
                    label: Text(a['time_limit_sec'] != null
                        ? '${(asInt(a['time_limit_sec']) / 60).round()} دقيقة'
                        : 'من غير وقت محدد')),
                if (a['due_at'] != null)
                  Chip(
                      label: Text(a['overdue'] == true
                          ? 'فات الموعد (هيتسجّل متأخر)'
                          : 'آخر موعد ${a['due_at'].toString().substring(0, 10)}')),
              ]),
              const SizedBox(height: RafiqTokens.s3),
              Text(
                  '${a['time_limit_sec'] != null ? 'أول ما تدوس «ابدأ» العدّاد هيشتغل وماينفعش توقفه. ' : ''}كل إجابة بتختارها بتتثبت فورًا. بعد التسليم هتشوف درجتك وشرح كل سؤال.'),
              const SizedBox(height: RafiqTokens.s4),
              FilledButton.icon(
                onPressed: busy ? null : onStart,
                icon: const Icon(Icons.play_arrow_rounded),
                label: Text(busy ? 'ثانية واحدة...' : 'ابدأ الاختبار'),
              ),
              if (error.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: RafiqTokens.s2),
                  child: Text(error,
                      style: const TextStyle(color: RafiqTokens.danger)),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _RunnerView extends StatefulWidget {
  const _RunnerView(
      {super.key, required this.api, required this.a, required this.onDone});
  final Api api;
  final Map<String, dynamic> a;
  final ValueChanged<Map<String, dynamic>> onDone;

  @override
  State<_RunnerView> createState() => _RunnerViewState();
}

class _RunnerViewState extends State<_RunnerView> {
  late Map<String, String> _answers;
  int _index = 0;
  int _left = 0;
  bool _limited = false;
  Timer? _timer;
  bool _sending = false;
  bool _confirming = false;
  bool _failed = false;
  bool _sent = false;

  @override
  void initState() {
    super.initState();
    _answers =
        asMap(widget.a['answers']).map((k, v) => MapEntry(k, v.toString()));
    _limited = widget.a['time_limit_sec'] != null &&
        widget.a['seconds_left'] != null;
    _left = asInt(widget.a['seconds_left']);
    if (_limited) {
      _timer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (!mounted) return;
        setState(() => _left = _left > 0 ? _left - 1 : 0);
        if (_left <= 0 && !_sent) _submit();
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _pick(String qid, String v) {
    if ((_answers[qid] ?? '').isNotEmpty || _sending) return;
    setState(() => _answers[qid] = v);
    widget.api.postJson2('/api/quizzes/${widget.a['assignment_id']}',
        {'action': 'check', 'questionId': qid, 'answer': v}).catchError((Object _) => <String, dynamic>{});
    widget.api.postJson2('/api/quizzes/${widget.a['assignment_id']}',
        {'action': 'save', 'answers': _answers}).catchError((Object _) => <String, dynamic>{});
  }

  Future<void> _submit() async {
    if (_sent) return;
    _sent = true;
    setState(() {
      _sending = true;
      _failed = false;
    });
    try {
      final d = await widget.api.postJson2(
          '/api/quizzes/${widget.a['assignment_id']}',
          {'action': 'submit', 'answers': _answers});
      _timer?.cancel();
      widget.onDone(asMap(d['assignment']));
    } catch (_) {
      if (!mounted) return;
      _sent = false;
      setState(() {
        _sending = false;
        _failed = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final questions = asMapList(widget.a['questions']);
    final q = questions.isEmpty ? null : questions[_index];
    final answered =
        questions.where((x) => (_answers[x['id']] ?? '').isNotEmpty).length;
    if (q == null) return const B2Error(message: 'الاختبار فاضي');
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
                '${widget.a['title']}${asInt(widget.a['attempt_no']) > 1 ? ' — المحاولة #${asInt(widget.a['attempt_no'])}' : ''}'),
            Text('جاوبت $answered من ${questions.length}'),
            if (_limited)
              Chip(
                avatar: const Icon(Icons.timer_rounded, size: 18),
                label: Text(fmtClock(_left),
                    style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: _left <= 60 ? RafiqTokens.danger : null)),
              ),
          ],
        ),
        const SizedBox(height: RafiqTokens.s3),
        B2Question(
          prompt: q['prompt']?.toString() ?? '',
          options: asStrList(q['options']),
          value: _answers[q['id']] ?? '',
          onPick: (v) => _pick(q['id'].toString(), v),
          tag: q['unit_name']?.toString(),
        ),
        const SizedBox(height: RafiqTokens.s4),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            OutlinedButton(
                onPressed:
                    _index == 0 ? null : () => setState(() => _index--),
                child: const Text('السابق')),
            OutlinedButton(
                onPressed: _index >= questions.length - 1
                    ? null
                    : () => setState(() => _index++),
                child: const Text('التالي')),
            FilledButton.icon(
              onPressed: _sending
                  ? null
                  : () {
                      if (answered < questions.length && !_confirming) {
                        setState(() => _confirming = true);
                      } else {
                        _submit();
                      }
                    },
              icon: const Icon(Icons.send_rounded),
              label: Text(_sending ? 'بنصحح...' : 'سلّم الاختبار'),
            ),
          ],
        ),
        if (_failed)
          const Padding(
            padding: EdgeInsets.only(top: RafiqTokens.s3),
            child: Text(
                'معرفناش نسلّم الاختبار، اتأكد من النت وجرّب تاني. إجاباتك محفوظة.',
                style: TextStyle(color: RafiqTokens.danger)),
          ),
        if (_confirming && !_sending)
          Padding(
            padding: const EdgeInsets.only(top: RafiqTokens.s3),
            child: B2Card(
              child: Row(
                children: [
                  Expanded(
                      child: Text(
                          'لسه فيه ${questions.length - answered} سؤال من غير إجابة. تسلّم برضه؟')),
                  TextButton(
                      onPressed: () => setState(() => _confirming = false),
                      child: const Text('أكمّل')),
                  FilledButton(onPressed: _submit, child: const Text('سلّم')),
                ],
              ),
            ),
          ),
        const SizedBox(height: RafiqTokens.s3),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (var i = 0; i < questions.length; i++)
              InkWell(
                onTap: () => setState(() => _index = i),
                child: Container(
                  width: 36,
                  height: 36,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    border: Border.all(color: RafiqTokens.plum),
                    borderRadius: BorderRadius.circular(10),
                    color: i == _index
                        ? RafiqTokens.plum
                        : (_answers[questions[i]['id']] ?? '').isNotEmpty
                            ? RafiqTokens.teal.withOpacity(0.15)
                            : null,
                  ),
                  child: Text('${i + 1}',
                      style: TextStyle(
                          color: i == _index ? Colors.white : null,
                          fontWeight: FontWeight.w800)),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _ResultView extends StatelessWidget {
  const _ResultView(
      {required this.a, required this.busy, required this.error, required this.onRetake});
  final Map<String, dynamic> a;
  final bool busy;
  final String error;
  final VoidCallback onRetake;

  @override
  Widget build(BuildContext context) {
    final pct = asInt(a['pct']);
    final grade = examGradeForPct(pct);
    final review = asMapList(a['review']);
    final attempts = asMapList(a['attempts']);
    return ListView(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      children: [
        B2Card(
          child: Column(
            children: [
              Text(a['title']?.toString() ?? '',
                  style: Theme.of(context).textTheme.titleLarge),
              Text('$pct%',
                  style: TextStyle(
                      fontSize: 44,
                      fontWeight: FontWeight.w900,
                      color: Color(grade.colorHex))),
              Text('${asInt(a['score'])}/${asInt(a['total'])}'),
              const SizedBox(height: RafiqTokens.s2),
              Wrap(spacing: 8, children: [
                Chip(label: Text('الوقت ${fmtClock(asInt(a['duration_sec']))}')),
                Chip(label: Text('+${asInt(a['xp'])} XP')),
                if (attempts.length > 1) ...[
                  Chip(label: Text('المحاولة #${attempts.length}')),
                  Chip(
                      label: Text(
                          'أفضل درجة: ${asInt(a['best_score'])}/${asInt(a['total'])} (${asInt(a['best_pct'])}%)')),
                ],
                if (a['late'] == true) const Chip(label: Text('اتسلّم متأخر')),
                if (a['timed_out'] == true) const Chip(label: Text('الوقت خلص')),
              ]),
              const SizedBox(height: RafiqTokens.s3),
              FilledButton.icon(
                onPressed: busy ? null : onRetake,
                icon: const Icon(Icons.refresh_rounded),
                label: Text(busy ? 'بنجهّز محاولة جديدة...' : 'إعادة الاختبار'),
              ),
              if (error.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: RafiqTokens.s2),
                  child: Text(error,
                      style: const TextStyle(color: RafiqTokens.danger)),
                ),
            ],
          ),
        ),
        if (attempts.length > 1) ...[
          const SizedBox(height: RafiqTokens.s4),
          B2Card(
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              for (final att in attempts)
                Chip(
                    label: Text(
                        'المحاولة ${asInt(att['attempt_no'])}: ${asInt(att['score'])}/${asInt(att['total'])} (${asInt(att['pct'])}%)')),
            ]),
          ),
        ],
        const SizedBox(height: RafiqTokens.s4),
        const Text('الأسئلة والشرح',
            style: TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: RafiqTokens.s2),
        for (var i = 0; i < review.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: RafiqTokens.s3),
            child: B2Card(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${i + 1}. ${review[i]['unit_name'] ?? ''}',
                      style: const TextStyle(
                          fontSize: 12, fontWeight: FontWeight.w700)),
                  Text(review[i]['prompt']?.toString() ?? '',
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  if (review[i]['ok'] == true)
                    Text('إجابتك صح: ${review[i]['correct_answer']}',
                        style: const TextStyle(
                            color: RafiqTokens.teal,
                            fontWeight: FontWeight.w700))
                  else ...[
                    Text(
                        'إجابتك: ${(review[i]['given']?.toString() ?? '').isEmpty ? 'ما جاوبتش' : review[i]['given']}',
                        style: const TextStyle(
                            color: RafiqTokens.danger,
                            fontWeight: FontWeight.w700)),
                    Text('الصح: ${review[i]['correct_answer']}',
                        style: const TextStyle(
                            color: RafiqTokens.teal,
                            fontWeight: FontWeight.w700)),
                  ],
                  if ((review[i]['explanation_ar']?.toString() ?? '')
                      .isNotEmpty)
                    Text(review[i]['explanation_ar'].toString()),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------

/// طباعة اختبار ولي الأمر (/quizzes/print/[id]): بيانات الطباعة من
/// `/api/parent-quizzes/<quizId>/print` (صلاحية ولي أمر — بتشتغل لو
/// جلسة ولي الأمر مفتوحة على نفس الجهاز)، والعرض ورقة أسئلة + مفتاح
/// إجابة، والطباعة الفعلية من صفحة الويب اللايف.
class QuizPrintScreen extends StatefulWidget {
  const QuizPrintScreen({super.key, required this.api, required this.quizId});
  final Api api;
  final String quizId;

  @override
  State<QuizPrintScreen> createState() => _QuizPrintScreenState();
}

class _QuizPrintScreenState extends State<QuizPrintScreen> {
  Map<String, dynamic>? _quiz;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await widget.api
          .getJson('/api/parent-quizzes/${widget.quizId}/print');
      if (!mounted) return;
      setState(() => _quiz = asMap(d['quiz']));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error =
          'ورقة الطباعة دي لولي الأمر بس — افتح دخول ولي الأمر الأول. ($e)');
    }
  }

  @override
  Widget build(BuildContext context) {
    final questions = asMapList(_quiz?['questions']);
    return Scaffold(
      appBar: AppBar(
        title: const Text('طباعة الاختبار'),
        actions: [
          IconButton(
            icon: const Icon(Icons.print_rounded),
            tooltip: 'اطبع من نسخة الويب',
            onPressed: () => openExternalUrl(
                widget.api.resolveUrl('/quizzes/print/${widget.quizId}')),
          ),
        ],
      ),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : _quiz == null
              ? const B2Loading()
              : ListView(
                  padding: const EdgeInsets.all(RafiqTokens.s4),
                  children: [
                    B2Card(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(_quiz!['title']?.toString() ?? '',
                              style:
                                  Theme.of(context).textTheme.titleLarge),
                          Text(
                              '${_quiz!['subject_name'] ?? ''} • ${questions.length} سؤال'),
                        ],
                      ),
                    ),
                    const SizedBox(height: RafiqTokens.s3),
                    for (var i = 0; i < questions.length; i++)
                      Padding(
                        padding:
                            const EdgeInsets.only(bottom: RafiqTokens.s3),
                        child: B2Card(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${i + 1}. ${questions[i]['prompt'] ?? ''}',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700)),
                              for (final opt
                                  in asStrList(questions[i]['options']))
                                Padding(
                                  padding: const EdgeInsets.only(
                                      top: RafiqTokens.s1),
                                  child: Text('• $opt'),
                                ),
                              if (questions[i]['correct_answer'] != null)
                                Padding(
                                  padding: const EdgeInsets.only(
                                      top: RafiqTokens.s2),
                                  child: Text(
                                      'مفتاح الإجابة: ${questions[i]['correct_answer']}',
                                      style: const TextStyle(
                                          color: RafiqTokens.teal,
                                          fontWeight: FontWeight.w700)),
                                ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
    );
  }
}
