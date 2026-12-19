import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../batch2_logic.dart';
import '../open_url.dart';
import '../subject_names.dart';
import '../theme.dart';
import 'batch2_common.dart';

/// امتحان تجريبي بوقت (/exam + /exam/[id]) + محاكي كامل (/exam-simulator)
/// + ورقة إجابة للطباعة — كلهم على نفس محرك `/api/learn/exam` اللايف.
/// التسليم بـsubmission_key بنفس صيغة الويب، ولو النت قطع بيتحفظ في
/// طابور أوفلاين محلي وبيتعاد بنفس المفتاح (شوف Api.submitExam).

class ExamSetupScreen extends StatefulWidget {
  const ExamSetupScreen({super.key, required this.api, this.simulator = false});
  final Api api;

  /// true = وضع المحاكي: ورقة كاملة وعدد مضاعف وشهادة.
  final bool simulator;

  @override
  State<ExamSetupScreen> createState() => _ExamSetupScreenState();
}

class _ExamSetupScreenState extends State<ExamSetupScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  String _subjectId = '';
  final Set<String> _unitIds = {};
  int _count = 10;
  int _spq = 60;
  bool _busy = false;
  List<Map<String, dynamic>> _outbox = [];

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
      final d = await widget.api.getJson('/api/learn/exam');
      final defaults = asMap(d['defaults']);
      if (defaults.isNotEmpty) {
        _count = asInt(defaults['count']) == 0 ? 10 : asInt(defaults['count']);
        _spq = asInt(defaults['secondsPerQuestion']) == 0
            ? 60
            : asInt(defaults['secondsPerQuestion']);
      }
      final subjects = asMapList(d['subjects']);
      if (subjects.isNotEmpty) _subjectId = subjects.first['id'].toString();
      _outbox = await widget.api.pendingExamSubmits();
      if (!mounted) return;
      setState(() => _data = d);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Map<String, dynamic>? get _subject {
    for (final s in asMapList(_data?['subjects'])) {
      if (s['id'].toString() == _subjectId) return s;
    }
    return null;
  }

  Future<void> _retryOutbox(Map<String, dynamic> item) async {
    final examId = item['examId'].toString();
    try {
      final answers = asMap(item['answers']);
      final data = await widget.api.submitExam(
          examId, answers, item['submission_key'].toString());
      if (!mounted) return;
      final exam = asMap(data['exam']);
      if (exam.isNotEmpty) {
        await Navigator.of(context).push(MaterialPageRoute(
            builder: (_) =>
                ExamRunnerScreen(api: widget.api, exam: exam)));
      }
      _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  Future<void> _start() async {
    final subject = _subject;
    if (subject == null || _busy) return;
    setState(() => _busy = true);
    try {
      final count = widget.simulator
          ? (asInt(subject['questions']) <
                  (_count * 2 < 10 ? 10 : _count * 2)
              ? asInt(subject['questions'])
              : (_count * 2 < 10 ? 10 : _count * 2))
          : _count;
      final created = await widget.api.postJson2('/api/learn/exam', {
        'subject_id': subject['id'],
        'unit_ids': widget.simulator ? <String>[] : _unitIds.toList(),
        'count': count,
        'seconds_per_question': _spq,
      });
      final got =
          await widget.api.getJson('/api/learn/exam/${created['id']}');
      final exam = asMap(got['exam']);
      if (!mounted) return;
      setState(() => _busy = false);
      if (exam.isEmpty || asMapList(exam['questions']).isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('الامتحان فاضي — جرّب مادة تانية')));
        return;
      }
      await Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => widget.simulator
            ? ExamSimulatorScreen(api: widget.api, exam: exam)
            : ExamRunnerScreen(api: widget.api, exam: exam),
      ));
      _load();
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final subjects = asMapList(_data?['subjects']);
    final history = asMapList(_data?['history']);
    final subject = _subject;
    final available = subject == null
        ? 0
        : _unitIds.isEmpty
            ? asInt(subject['questions'])
            : asMapList(subject['units'])
                .where((u) => _unitIds.contains(u['id'].toString()))
                .fold(0, (s, u) => s + asInt(u['questions']));
    final finalCount = _count < available ? _count : available;
    return Scaffold(
      appBar: AppBar(
          title: Text(widget.simulator ? 'امتحان محاكي كامل' : 'امتحان تجريبي')),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : _data == null
              ? const B2Loading()
              : ListView(
                  padding: const EdgeInsets.all(RafiqTokens.s4),
                  children: [
                    Text(
                      widget.simulator
                          ? 'ورقة امتحان كاملة زي المدرسة: كل الأسئلة قدامك، مؤقت واحد للورقة كلها، تصحيح فوري وشهادة.'
                          : 'اختار المادة والوحدات وعدد الأسئلة والوقت. المؤقّت بيعدّ وبيسلّم لوحده لما الوقت يخلص.',
                      style: theme.textTheme.bodyMedium,
                    ),
                    const SizedBox(height: RafiqTokens.s4),
                    if (_outbox.isNotEmpty) ...[
                      B2Card(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('تسليمات مستنية النت',
                                style: TextStyle(fontWeight: FontWeight.w800)),
                            for (final item in _outbox)
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                    'امتحان ${item['examId']} — محفوظ بنفس مفتاح التسليم'),
                                trailing: FilledButton(
                                  onPressed: () => _retryOutbox(item),
                                  child: const Text('ابعت دلوقتي'),
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(height: RafiqTokens.s4),
                    ],
                    const Text('١. اختار المادة',
                        style: TextStyle(fontWeight: FontWeight.w800)),
                    const SizedBox(height: RafiqTokens.s2),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final s in subjects)
                          ChoiceChip(
                            label: Text(
                                '${subjectShortName(s)} (${asInt(s['questions'])})'),
                            selected: s['id'].toString() == _subjectId,
                            onSelected: (_) => setState(() {
                              _subjectId = s['id'].toString();
                              _unitIds.clear();
                            }),
                          ),
                      ],
                    ),
                    if (!widget.simulator &&
                        subject != null &&
                        asMapList(subject['units']).isNotEmpty) ...[
                      const SizedBox(height: RafiqTokens.s4),
                      const Text('٢. اختار الوحدات (فاضي = الكل)',
                          style: TextStyle(fontWeight: FontWeight.w800)),
                      const SizedBox(height: RafiqTokens.s2),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          for (final u in asMapList(subject['units']))
                            FilterChip(
                              label: Text(
                                  '${u['name']} (${asInt(u['questions'])})'),
                              selected:
                                  _unitIds.contains(u['id'].toString()),
                              onSelected: (on) => setState(() {
                                if (on) {
                                  _unitIds.add(u['id'].toString());
                                } else {
                                  _unitIds.remove(u['id'].toString());
                                }
                              }),
                            ),
                        ],
                      ),
                    ],
                    if (!widget.simulator) ...[
                      const SizedBox(height: RafiqTokens.s4),
                      const Text('٣. عدد الأسئلة',
                          style: TextStyle(fontWeight: FontWeight.w800)),
                      const SizedBox(height: RafiqTokens.s2),
                      Wrap(
                        spacing: 8,
                        children: [
                          for (final c in kExamCounts)
                            ChoiceChip(
                              label: Text('$c سؤال'),
                              selected: _count == c,
                              onSelected: (_) => setState(() => _count = c),
                            ),
                        ],
                      ),
                      const SizedBox(height: RafiqTokens.s4),
                      const Text('٤. الوقت لكل سؤال',
                          style: TextStyle(fontWeight: FontWeight.w800)),
                      const SizedBox(height: RafiqTokens.s2),
                      Wrap(
                        spacing: 8,
                        children: [
                          for (final sec in kExamSecondsOptions)
                            ChoiceChip(
                              label: Text('$sec ثانية'),
                              selected: _spq == sec,
                              onSelected: (_) => setState(() => _spq = sec),
                            ),
                        ],
                      ),
                    ],
                    const SizedBox(height: RafiqTokens.s5),
                    FilledButton.icon(
                      onPressed: _busy || finalCount < 5 ? null : _start,
                      icon: const Icon(Icons.play_arrow_rounded),
                      label: Text(_busy
                          ? 'بنجهز الامتحان...'
                          : 'ابدأ — $finalCount سؤال في ${((finalCount * _spq) / 60).round()} دقيقة'),
                    ),
                    if (finalCount < 5)
                      const Padding(
                        padding: EdgeInsets.only(top: RafiqTokens.s2),
                        child: Text('لازم على الأقل ٥ أسئلة متاحة'),
                      ),
                    if (!widget.simulator && history.isNotEmpty) ...[
                      const SizedBox(height: RafiqTokens.s6),
                      const Text('امتحاناتك اللي فاتت',
                          style: TextStyle(fontWeight: FontWeight.w800)),
                      const SizedBox(height: RafiqTokens.s2),
                      for (final h in history)
                        Card(
                          child: ListTile(
                            title: Text(h['title']?.toString() ?? ''),
                            subtitle: Text(h['started_at']
                                    ?.toString()
                                    .substring(0, 10) ??
                                ''),
                            trailing: h['status'] == 'done'
                                ? Text(
                                    '${asInt(h['score'])}/${asInt(h['total'])} (${asInt(h['pct'])}%) — ${examGradeForPct(asInt(h['pct'])).label}')
                                : const Text('لسه ما خلصش',
                                    style: TextStyle(
                                        color: RafiqTokens.cobalt,
                                        fontWeight: FontWeight.w700)),
                            onTap: () async {
                              final got = await widget.api
                                  .getJson('/api/learn/exam/${h['id']}');
                              if (!mounted) return;
                              final exam = asMap(got['exam']);
                              if (exam.isEmpty) return;
                              await Navigator.of(context).push(
                                  MaterialPageRoute(
                                      builder: (_) => ExamRunnerScreen(
                                          api: widget.api, exam: exam)));
                              _load();
                            },
                          ),
                        ),
                    ],
                  ],
                ),
    );
  }
}

// ---------------------------------------------------------------------------

class ExamRunnerScreen extends StatefulWidget {
  const ExamRunnerScreen({super.key, required this.api, required this.exam});
  final Api api;
  final Map<String, dynamic> exam;

  @override
  State<ExamRunnerScreen> createState() => _ExamRunnerScreenState();
}

class _ExamRunnerScreenState extends State<ExamRunnerScreen> {
  late Map<String, dynamic> _exam;
  late Map<String, String> _answers;
  int _index = 0;
  int _left = 0;
  Timer? _timer;
  bool _sending = false;
  bool _confirming = false;
  bool _sent = false;

  @override
  void initState() {
    super.initState();
    _exam = widget.exam;
    _answers = asMap(_exam['answers'])
        .map((k, v) => MapEntry(k, v.toString()));
    if (_exam['status'] != 'done') {
      _left = asInt(_exam['seconds_left'] ?? _exam['time_limit_sec']);
      _timer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (!mounted) return;
        setState(() => _left = _left > 0 ? _left - 1 : 0);
        if (_left <= 0 && !_sent) _submit();
      });
      if (_answers.isNotEmpty) {
        widget.api.postJson2('/api/learn/exam/${_exam['id']}',
            {'action': 'save', 'answers': _answers}).catchError((Object _) => <String, dynamic>{});
      }
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _pick(String qid, String v) async {
    if ((_answers[qid] ?? '').isNotEmpty || _sending) return;
    setState(() => _answers[qid] = v);
    // check زي الويب: بيقفل السؤال وبيسجل في المعركة (النتيجة مش بتتعرض).
    widget.api.postJson2('/api/learn/exam/${_exam['id']}',
        {'action': 'check', 'questionId': qid, 'answer': v}).catchError((Object _) => <String, dynamic>{});
    widget.api.postJson2('/api/learn/exam/${_exam['id']}',
        {'action': 'save', 'answers': _answers}).catchError((Object _) => <String, dynamic>{});
  }

  Future<void> _submit() async {
    if (_sent) return;
    _sent = true;
    setState(() => _sending = true);
    try {
      final data = await widget.api.submitExam(
          _exam['id'].toString(), _answers, examSubmissionKey(_exam['id'].toString()));
      final exam = asMap(data['exam']);
      if (!mounted) return;
      _timer?.cancel();
      setState(() {
        if (exam.isNotEmpty) _exam = exam;
        _sending = false;
      });
    } catch (e) {
      if (!mounted) return;
      _sent = false;
      setState(() => _sending = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_exam['status'] == 'done') {
      return ExamReportScreen(api: widget.api, exam: _exam);
    }
    final questions = asMapList(_exam['questions']);
    final units = {
      for (final u in asMapList(_exam['units'])) u['id'].toString(): u['name']?.toString() ?? ''
    };
    final q = questions.isEmpty ? null : questions[_index];
    final answered =
        questions.where((x) => (_answers[x['id']] ?? '').isNotEmpty).length;
    return Scaffold(
      appBar: AppBar(title: Text(_exam['title']?.toString() ?? 'امتحان')),
      body: q == null
          ? const B2Error(message: 'الامتحان فاضي')
          : ListView(
              padding: const EdgeInsets.all(RafiqTokens.s4),
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('جاوبت $answered من ${questions.length}'),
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
                            color: i == _index
                                ? RafiqTokens.plum
                                : (_answers[questions[i]['id']] ?? '')
                                        .isNotEmpty
                                    ? RafiqTokens.teal.withOpacity(0.15)
                                    : null,
                            border: Border.all(color: RafiqTokens.plum),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text('${i + 1}',
                              style: TextStyle(
                                  color: i == _index ? Colors.white : null,
                                  fontWeight: FontWeight.w800)),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: RafiqTokens.s4),
                B2Question(
                  prompt: q['prompt']?.toString() ?? '',
                  options: asStrList(q['options']),
                  value: _answers[q['id']] ?? '',
                  onPick: (v) => _pick(q['id'].toString(), v),
                  tag: units[q['unit_id']?.toString()],
                ),
                const SizedBox(height: RafiqTokens.s4),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    OutlinedButton(
                      onPressed: _index == 0
                          ? null
                          : () => setState(() => _index--),
                      child: const Text('السابق'),
                    ),
                    OutlinedButton(
                      onPressed: _index >= questions.length - 1
                          ? null
                          : () => setState(() => _index++),
                      child: const Text('التالي'),
                    ),
                    FilledButton.icon(
                      onPressed: _sending
                          ? null
                          : () {
                              if (answered < questions.length &&
                                  !_confirming) {
                                setState(() => _confirming = true);
                              } else {
                                _submit();
                              }
                            },
                      icon: const Icon(Icons.send_rounded),
                      label: Text(_sending ? 'بنصحح...' : 'سلّم الامتحان'),
                    ),
                  ],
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
                              onPressed: () =>
                                  setState(() => _confirming = false),
                              child: const Text('أكمّل')),
                          FilledButton(
                              onPressed: _submit, child: const Text('سلّم')),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
    );
  }
}

// ---------------------------------------------------------------------------

/// تقرير الامتحان + ورقة الإجابة (من `/answer-sheet`) مع زرار طباعة
/// بيفتح صفحة الويب اللايف للامتحان (طباعة المتصفح) — الطباعة الأصلية
/// من Flutter Web لسه مش مكافئة لطباعة الويب.
class ExamReportScreen extends StatelessWidget {
  const ExamReportScreen({super.key, required this.api, required this.exam});
  final Api api;
  final Map<String, dynamic> exam;

  @override
  Widget build(BuildContext context) {
    final report = asMap(exam['report']);
    final pct = asInt(report['pct']);
    final grade = examGradeForPct(pct);
    final units = asMapList(report['units']);
    final wrong = asMapList(report['wrong']);
    return Scaffold(
      appBar: AppBar(title: const Text('نتيجة الامتحان')),
      body: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          B2Card(
            child: Column(
              children: [
                Text(exam['title']?.toString() ?? '',
                    style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: RafiqTokens.s2),
                Text('$pct%',
                    style: TextStyle(
                        fontSize: 44,
                        fontWeight: FontWeight.w900,
                        color: Color(grade.colorHex))),
                Text(
                    '${asInt(exam['score'])}/${asInt(exam['total'])} • التقدير: ${grade.label}'),
                const SizedBox(height: RafiqTokens.s2),
                Wrap(spacing: 8, children: [
                  Chip(label: Text('الوقت ${fmtClock(asInt(exam['duration_sec']))}')),
                  Chip(label: Text('+${asInt(report['xp'])} XP')),
                  if (report['timedOut'] == true)
                    const Chip(label: Text('الوقت خلص')),
                ]),
              ],
            ),
          ),
          if (units.isNotEmpty) ...[
            const SizedBox(height: RafiqTokens.s4),
            const Text('درجتك في كل وحدة',
                style: TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: RafiqTokens.s2),
            B2Card(child: B2UnitBars(units: units)),
          ],
          if (wrong.isNotEmpty) ...[
            const SizedBox(height: RafiqTokens.s4),
            B2Card(
              child: Text(
                  'نقط الضعف: غلطت في ${wrong.length} سؤال — الأسئلة دي اتضافت لمراجعة اليوم.'),
            ),
          ],
          const SizedBox(height: RafiqTokens.s4),
          FilledButton.icon(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
                builder: (_) =>
                    AnswerSheetScreen(api: api, examId: exam['id'].toString()))),
            icon: const Icon(Icons.description_rounded),
            label: const Text('ورقة الإجابة والتصحيح'),
          ),
          const SizedBox(height: RafiqTokens.s2),
          OutlinedButton.icon(
            onPressed: () => openExternalUrl(
                api.resolveUrl('/exam/${exam['id']}')),
            icon: const Icon(Icons.print_rounded),
            label: const Text('اطبع من نسخة الويب'),
          ),
        ],
      ),
    );
  }
}

class AnswerSheetScreen extends StatefulWidget {
  const AnswerSheetScreen({super.key, required this.api, required this.examId});
  final Api api;
  final String examId;

  @override
  State<AnswerSheetScreen> createState() => _AnswerSheetScreenState();
}

class _AnswerSheetScreenState extends State<AnswerSheetScreen> {
  Map<String, dynamic>? _sheet;
  String? _error;
  bool _showExp = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await widget.api
          .getJson('/api/learn/exam/${widget.examId}/answer-sheet');
      if (!mounted) return;
      setState(() => _sheet = asMap(d['answerSheet']));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final sheet = asMap(_sheet?['sheet']);
    final rows = asMapList(sheet['rows']);
    final grade = examGradeForPct(asInt(sheet['pct']));
    return Scaffold(
      appBar: AppBar(
        title: const Text('ورقة الإجابة'),
        actions: [
          IconButton(
            icon: const Icon(Icons.print_rounded),
            tooltip: 'اطبع من نسخة الويب',
            onPressed: () => openExternalUrl(
                widget.api.resolveUrl('/exam/${widget.examId}')),
          ),
        ],
      ),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : _sheet == null
              ? const B2Loading()
              : ListView(
                  padding: const EdgeInsets.all(RafiqTokens.s4),
                  children: [
                    B2Card(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(_sheet!['title']?.toString() ?? '',
                              style:
                                  Theme.of(context).textTheme.titleLarge),
                          Text(
                              '${_sheet!['childName'] ?? ''} • ${_sheet!['gradeLevel'] ?? ''} • الوقت ${fmtClock(asInt(_sheet!['durationSec']))}'),
                          const SizedBox(height: RafiqTokens.s2),
                          Text(
                            'الدرجة النهائية: ${asInt(sheet['score'])} من ${asInt(sheet['total'])} (${asInt(sheet['pct'])}%) — التقدير: ${grade.label}',
                            style: TextStyle(
                                fontWeight: FontWeight.w900,
                                color: Color(grade.colorHex)),
                          ),
                          const SizedBox(height: RafiqTokens.s2),
                          Wrap(spacing: 8, children: [
                            Chip(
                                label: Text(
                                    'صح: ${asInt(asMap(sheet['counts'])['correct'])}')),
                            Chip(
                                label: Text(
                                    'غلط: ${asInt(asMap(sheet['counts'])['wrong'])}')),
                            Chip(
                                label: Text(
                                    'من غير إجابة: ${asInt(asMap(sheet['counts'])['blank'])}')),
                          ]),
                          SwitchListTile(
                            contentPadding: EdgeInsets.zero,
                            title: const Text('إظهار الشرح'),
                            value: _showExp,
                            onChanged: (v) => setState(() => _showExp = v),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: RafiqTokens.s3),
                    for (final r in rows)
                      Padding(
                        padding:
                            const EdgeInsets.only(bottom: RafiqTokens.s3),
                        child: B2Card(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                      '${asInt(r['number'])}. ${r['unit_name'] ?? ''}',
                                      style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w700)),
                                  Chip(
                                    label: Text(r['status'] == 'correct'
                                        ? 'صح ✓ • ${asInt(r['earned'])}/${asInt(r['marks'])}'
                                        : r['status'] == 'blank'
                                            ? 'ما جاوبتش • 0/${asInt(r['marks'])}'
                                            : 'غلط ✗ • 0/${asInt(r['marks'])}'),
                                  ),
                                ],
                              ),
                              Text(r['prompt']?.toString() ?? '',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700)),
                              const SizedBox(height: RafiqTokens.s1),
                              if (r['status'] == 'correct')
                                Text('إجابتك: ${r['given']}',
                                    style: const TextStyle(
                                        color: RafiqTokens.teal,
                                        fontWeight: FontWeight.w700))
                              else ...[
                                Text(
                                    'إجابتك: ${(r['given']?.toString() ?? '').isEmpty ? 'ما جاوبتش' : r['given']}',
                                    style: const TextStyle(
                                        color: RafiqTokens.danger,
                                        fontWeight: FontWeight.w700)),
                                Text('الصح: ${r['correct_answer']}',
                                    style: const TextStyle(
                                        color: RafiqTokens.teal,
                                        fontWeight: FontWeight.w700)),
                              ],
                              if (_showExp &&
                                  (r['explanation_ar']?.toString() ?? '')
                                      .isNotEmpty)
                                Padding(
                                  padding: const EdgeInsets.only(
                                      top: RafiqTokens.s1),
                                  child: Text(r['explanation_ar'].toString()),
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

// ---------------------------------------------------------------------------

/// المحاكي الكامل: كل الأسئلة في ورقة واحدة + مؤقت واحد + شهادة.
class ExamSimulatorScreen extends StatefulWidget {
  const ExamSimulatorScreen({super.key, required this.api, required this.exam});
  final Api api;
  final Map<String, dynamic> exam;

  @override
  State<ExamSimulatorScreen> createState() => _ExamSimulatorScreenState();
}

class _ExamSimulatorScreenState extends State<ExamSimulatorScreen> {
  late Map<String, String> _answers;
  int _left = 0;
  Timer? _timer;
  bool _busy = false;
  bool _sent = false;
  Map<String, dynamic>? _resultExam;

  @override
  void initState() {
    super.initState();
    _answers = asMap(widget.exam['answers'])
        .map((k, v) => MapEntry(k, v.toString()));
    _left = asInt(widget.exam['seconds_left'] ?? widget.exam['time_limit_sec']);
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() => _left = _left > 0 ? _left - 1 : 0);
      if (_left <= 0 && !_sent) _submit();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sent) return;
    _sent = true;
    setState(() => _busy = true);
    try {
      final data = await widget.api.submitExam(widget.exam['id'].toString(),
          _answers, examSubmissionKey(widget.exam['id'].toString()));
      if (!mounted) return;
      _timer?.cancel();
      setState(() {
        _resultExam = asMap(data['exam']);
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      _sent = false;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    final questions = asMapList(widget.exam['questions']);
    final answered =
        questions.where((q) => (_answers[q['id']] ?? '').isNotEmpty).length;
    final result = _resultExam;
    if (result != null) {
      final report = asMap(result['report']);
      final pct = asInt(report['pct']);
      final grade = examGradeForPct(pct);
      return Scaffold(
        appBar: AppBar(title: const Text('شهادة امتحان محاكي')),
        body: ListView(
          padding: const EdgeInsets.all(RafiqTokens.s4),
          children: [
            B2Card(
              child: Column(
                children: [
                  const Icon(Icons.emoji_events_rounded,
                      size: 52, color: RafiqTokens.marigold),
                  const Text('شهادة امتحان محاكي',
                      style: TextStyle(fontWeight: FontWeight.w800)),
                  Text(widget.exam['title']?.toString() ?? ''),
                  Text('$pct%',
                      style: TextStyle(
                          fontSize: 46,
                          fontWeight: FontWeight.w900,
                          color: Color(grade.colorHex))),
                  Text(
                      'التقدير: ${grade.label} — ${asInt(result['score'])} من ${asInt(result['total'])}'),
                  Text(
                      'الوقت: ${fmtClock(asInt(result['duration_sec']))} • +${asInt(report['xp'])} XP${report['timedOut'] == true ? ' • الوقت خلص' : ''}'),
                  const SizedBox(height: RafiqTokens.s3),
                  Wrap(spacing: 8, children: [
                    FilledButton.icon(
                      onPressed: () => openExternalUrl(widget.api
                          .resolveUrl('/exam/${widget.exam['id']}')),
                      icon: const Icon(Icons.print_rounded),
                      label: const Text('اطبع الشهادة من الويب'),
                    ),
                    OutlinedButton(
                      onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(
                              builder: (_) => AnswerSheetScreen(
                                  api: widget.api,
                                  examId: widget.exam['id'].toString()))),
                      child: const Text('ورقة الإجابة والتصحيح'),
                    ),
                  ]),
                ],
              ),
            ),
            if (asMapList(report['units']).isNotEmpty) ...[
              const SizedBox(height: RafiqTokens.s4),
              const Text('درجتك في كل وحدة',
                  style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: RafiqTokens.s2),
              B2Card(child: B2UnitBars(units: asMapList(report['units']))),
            ],
          ],
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(title: const Text('ورقة المحاكي')),
      body: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          B2Card(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Chip(
                  avatar: const Icon(Icons.timer_rounded, size: 18),
                  label: Text(fmtClock(_left),
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                ),
                Text('جاوبت $answered من ${asInt(widget.exam['total'])}'),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(right: RafiqTokens.s3),
                    child: LinearProgressIndicator(
                      value: questions.isEmpty
                          ? 0
                          : answered / questions.length,
                      minHeight: 10,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: RafiqTokens.s3),
          B2Card(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Column(
                    children: [
                      Text(widget.exam['title']?.toString() ?? '',
                          style: Theme.of(context).textTheme.titleLarge),
                      Text(
                          'الدرجة الكلية: ${asInt(widget.exam['total'])} • الوقت: ${(asInt(widget.exam['time_limit_sec']) / 60).round()} دقيقة'),
                      const Divider(),
                    ],
                  ),
                ),
                for (var i = 0; i < questions.length; i++) ...[
                  Text('${i + 1}. ${questions[i]['prompt'] ?? ''}',
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: RafiqTokens.s2),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final opt in asStrList(questions[i]['options']))
                        ChoiceChip(
                          label: Text(opt),
                          selected: _answers[questions[i]['id']] == opt,
                          onSelected: (_answers[questions[i]['id']] ?? '')
                                  .isNotEmpty
                              ? null
                              : (_) {
                                  setState(() => _answers[
                                      questions[i]['id'].toString()] = opt);
                                  widget.api.postJson2(
                                      '/api/learn/exam/${widget.exam['id']}', {
                                    'action': 'check',
                                    'questionId': questions[i]['id'],
                                    'answer': opt,
                                  }).catchError((Object _) => <String, dynamic>{});
                                  widget.api.postJson2(
                                      '/api/learn/exam/${widget.exam['id']}', {
                                    'action': 'save',
                                    'answers': _answers,
                                  }).catchError((Object _) => <String, dynamic>{});
                                },
                        ),
                    ],
                  ),
                  const SizedBox(height: RafiqTokens.s4),
                ],
                FilledButton.icon(
                  onPressed: _busy ? null : _submit,
                  icon: const Icon(Icons.send_rounded),
                  label: Text(_busy
                      ? 'بنصحح…'
                      : 'سلّم الورقة ($answered/${asInt(widget.exam['total'])} متجاوب)'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
