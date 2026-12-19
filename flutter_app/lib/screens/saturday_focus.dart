import 'package:flutter/material.dart';

import '../api.dart';
import '../theme.dart';
import 'batch2_common.dart';

/// اختبار السبت (/saturday-test) + مراجعة مركزة (/focus-review)
/// + وضع امتحان الغد (/exam-tomorrow) — نفس APIs الويب اللايف.

// ---------------------------------------------------------------------------

class SaturdayTestScreen extends StatefulWidget {
  const SaturdayTestScreen({super.key, required this.api});
  final Api api;

  @override
  State<SaturdayTestScreen> createState() => _SaturdayTestScreenState();
}

class _SaturdayTestScreenState extends State<SaturdayTestScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  int _index = 0;
  String? _reveal;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      var payload =
          await widget.api.getJson('/api/learn/ten-more', {'view': 'saturday'});
      if (payload['isSaturday'] == true &&
          payload['started'] != true &&
          asInt(payload['available']) > 0) {
        payload = await widget.api
            .getJson('/api/learn/ten-more', {'view': 'saturday', 'start': '1'});
      }
      if (!mounted) return;
      final items = asMapList(payload['items']);
      final firstOpen = items.indexWhere((i) => i['answered'] != true);
      setState(() {
        _data = payload;
        _index = firstOpen == -1 ? items.length : firstOpen;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<void> _answer(String v) async {
    final items = asMapList(_data?['items']);
    if (_index >= items.length || _busy || _reveal != null) return;
    final item = items[_index];
    setState(() => _busy = true);
    try {
      final j = await widget.api.postJson2('/api/learn/ten-more', {
        'action': 'saturday-answer',
        'questionId': item['question_id'],
        'answer': v,
      });
      final updated = asMapList(j['items'])
          .where((i) => i['question_id'] == item['question_id'])
          .firstOrNull;
      if (!mounted) return;
      setState(() {
        _data = j;
        _reveal = updated?['correct_answer']?.toString() ?? '';
        _busy = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final items = asMapList(data?['items']);
    final item = (data != null && _index < items.length) ? items[_index] : null;
    final done = data != null && items.isNotEmpty && _index >= items.length;
    final summary = asMap(data?['summary']);
    return Scaffold(
      appBar: AppBar(title: const Text('اختبار السبت من دفتر الأخطاء')),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : data == null
              ? const B2Loading()
              : ListView(
                  padding: const EdgeInsets.all(RafiqTokens.s4),
                  children: [
                    const B2Card(
                        child: Text(
                            'كل سبت اختبار قصير من أخطاء الأسبوع، عشان نشوف اتحسنت في إيه ولسه بتغلط في إيه.')),
                    const SizedBox(height: RafiqTokens.s4),
                    if (data['started'] != true)
                      B2Card(
                        child: Column(
                          children: [
                            Text(
                              data['isSaturday'] == true
                                  ? (asInt(data['available']) == 0
                                      ? 'دفتر أخطائك فاضي — مفيش اختبار النهارده 🎉'
                                      : 'بنجهز اختبارك…')
                                  : 'الاختبار بيكون يوم السبت',
                              style: const TextStyle(
                                  fontWeight: FontWeight.w800, fontSize: 18),
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: RafiqTokens.s2),
                            Text(
                              data['isSaturday'] == true
                                  ? 'برافو، مفيش أخطاء مفتوحة الأسبوع ده.'
                                  : 'عندك ${asInt(data['available'])} غلطات في الدفتر — تعالى السبت الجاي نختبرهم، أو راجعهم دلوقتي من دفتر الأخطاء.',
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                    if (data['started'] == true && item != null) ...[
                      Text(
                          'سؤال ${_index + 1} من ${items.length} — ${item['subject_name'] ?? ''}${(item['lesson_name']?.toString() ?? '').isNotEmpty ? ' • ${item['lesson_name']}' : ''}',
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                      const SizedBox(height: RafiqTokens.s2),
                      B2Question(
                        prompt: asMap(item['question'])['prompt']?.toString() ?? '',
                        options: asStrList(asMap(item['question'])['options']),
                        value: _reveal == null
                            ? ''
                            : (item['correct_answer']?.toString() ?? ''),
                        onPick: _busy ? null : _answer,
                      ),
                      if (_reveal != null) ...[
                        const SizedBox(height: RafiqTokens.s3),
                        B2Card(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                item['correct'] == true
                                    ? 'صح! برافو 👏'
                                    : 'الصح: $_reveal',
                                style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: item['correct'] == true
                                        ? RafiqTokens.teal
                                        : RafiqTokens.danger),
                              ),
                              if ((item['explanation_ar']?.toString() ?? '')
                                  .isNotEmpty)
                                Text(item['explanation_ar'].toString()),
                            ],
                          ),
                        ),
                        const SizedBox(height: RafiqTokens.s3),
                        FilledButton(
                          onPressed: () => setState(() {
                            _index++;
                            _reveal = null;
                          }),
                          child: Text(_index + 1 >= items.length
                              ? 'شوف النتيجة'
                              : 'السؤال اللي بعده'),
                        ),
                      ],
                    ],
                    if (data['started'] == true && done)
                      B2Card(
                        child: Column(
                          children: [
                            Text('${asInt(summary['correct'])}/${asInt(summary['total'])}',
                                style: const TextStyle(
                                    fontSize: 38,
                                    fontWeight: FontWeight.w900,
                                    color: RafiqTokens.teal)),
                            Text(summary['message']?.toString() ?? '',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                    fontWeight: FontWeight.w800)),
                            const SizedBox(height: RafiqTokens.s2),
                            const Text(
                                'النتيجة دي باينة لولي الأمر في لوحته: اتحسنت في إيه ولسه بتغلط في إيه.',
                                textAlign: TextAlign.center),
                          ],
                        ),
                      ),
                  ],
                ),
    );
  }
}

// ---------------------------------------------------------------------------

class FocusReviewScreen extends StatefulWidget {
  const FocusReviewScreen({super.key, required this.api});
  final Api api;

  @override
  State<FocusReviewScreen> createState() => _FocusReviewScreenState();
}

class _FocusReviewScreenState extends State<FocusReviewScreen> {
  List<Map<String, dynamic>>? _items;
  String? _error;
  int _index = 0;
  bool _revealed = false;
  bool _lastCorrect = false;
  String _correctAnswer = '';
  final List<Map<String, dynamic>> _answers = [];
  final DateTime _startedAt = DateTime.now();
  late final String _submissionKey =
      'focus-${DateTime.now().millisecondsSinceEpoch}';
  Map<String, dynamic>? _finished;

  static const _kindLabels = {
    'word': 'كلمة ضعيفة',
    'question': 'سؤال من نقطة ضعف',
    'times': 'جدول ضرب',
  };

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await widget.api.getJson('/api/learn/focus-review');
      if (!mounted) return;
      setState(() => _items = asMapList(d['items']));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Map<String, dynamic>? get _item =>
      _items != null && _index < _items!.length ? _items![_index] : null;

  Future<void> _record(String givenText, {num? givenNum}) async {
    final item = _item;
    if (item == null || _revealed) return;
    final kind = item['kind']?.toString() ?? '';
    var correctAnswer = kind == 'word'
        ? (item['meaning_ar']?.toString() ?? '')
        : kind == 'times'
            ? '${asInt(item['a']) * asInt(item['b'])}'
            : '';
    var ok = false;
    try {
      final j = await widget.api.postJson2('/api/learn/focus-review', {
        'kind': kind,
        'id': item['id'],
        'answer': givenText,
        if (kind == 'times')
          ...{'a': item['a'], 'b': item['b'], 'given': givenNum},
      });
      ok = j['correct'] == true;
      if ((j['correct_answer']?.toString() ?? '').isNotEmpty) {
        correctAnswer = j['correct_answer'].toString();
      }
    } catch (_) {}
    _answers.add({
      'kind': kind,
      'id': item['id'],
      'answer': givenText,
      if (kind == 'times') 'given': givenNum ?? num.tryParse(givenText),
      '_ok': ok,
      '_correctAnswer': correctAnswer,
      '_item': item,
    });
    if (!mounted) return;
    setState(() {
      _revealed = true;
      _lastCorrect = ok;
      _correctAnswer = correctAnswer;
    });
  }

  Future<void> _next() async {
    if (_items == null) return;
    if (_index + 1 >= _items!.length) {
      try {
        final j = await widget.api.postJson2('/api/learn/focus-review', {
          'action': 'finish',
          'answers': _answers
              .map((a) => {
                    'kind': a['kind'],
                    'id': a['id'],
                    'answer': a['answer'],
                    if (a['kind'] == 'times') 'given': a['given'],
                  })
              .toList(),
          'submission_key': _submissionKey,
          'duration_sec':
              DateTime.now().difference(_startedAt).inSeconds,
        });
        if (!mounted) return;
        setState(() => _finished = j);
      } catch (_) {
        if (!mounted) return;
        setState(() => _finished = {'xp': 0});
      }
      return;
    }
    setState(() {
      _index++;
      _revealed = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    final item = _item;
    final finished = _finished;
    if (finished != null) {
      final score = _answers.where((a) => a['_ok'] == true).length;
      final wrong = _answers.where((a) => a['_ok'] != true).toList();
      return Scaffold(
        appBar: AppBar(title: const Text('المراجعة المركزة')),
        body: ListView(
          padding: const EdgeInsets.all(RafiqTokens.s4),
          children: [
            B2Card(
              child: Column(
                children: [
                  const Text('خلصت المراجعة المركزة!',
                      style: TextStyle(
                          fontSize: 20, fontWeight: FontWeight.w900)),
                  const SizedBox(height: RafiqTokens.s3),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Chip(label: Text('$score/${_answers.length} صح')),
                      const SizedBox(width: RafiqTokens.s2),
                      Chip(label: Text('+${asInt(finished['xp'])} XP')),
                    ],
                  ),
                  const SizedBox(height: RafiqTokens.s2),
                  Text(wrong.isEmpty
                      ? 'كل نقاط الضعف اتراجعت صح، برافو!'
                      : 'اللي غلطت فيه اتسجل وهيظهر تاني في مراجعة اليوم.'),
                ],
              ),
            ),
            if (wrong.isNotEmpty) ...[
              const SizedBox(height: RafiqTokens.s4),
              const Text('راجع دول تاني:',
                  style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: RafiqTokens.s2),
              for (final w in wrong)
                Padding(
                  padding: const EdgeInsets.only(bottom: RafiqTokens.s2),
                  child: B2Card(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          w['_item']['kind'] == 'word'
                              ? (w['_item']['word']?.toString() ?? '')
                              : w['_item']['kind'] == 'question'
                                  ? (w['_item']['prompt']?.toString() ?? '')
                                  : '${asInt(w['_item']['a'])} × ${asInt(w['_item']['b'])}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        Text(w['_correctAnswer']?.toString() ?? '',
                            style: const TextStyle(
                                color: RafiqTokens.teal,
                                fontWeight: FontWeight.w700)),
                      ],
                    ),
                  ),
                ),
            ],
          ],
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(title: const Text('مراجعة مركزة على نقاط الضعف')),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : items == null
              ? const B2Loading()
              : items.isEmpty
                  ? const B2Error(
                      message:
                          'مفيش نقاط ضعف محتاجة مراجعة مركزة دلوقتي 🎉\nحل أسئلة في دروسك، واللي تغلط فيه هيتجمع هنا.')
                  : item == null
                      ? const B2Loading()
                      : ListView(
                          padding: const EdgeInsets.all(RafiqTokens.s4),
                          children: [
                            Row(
                              mainAxisAlignment:
                                  MainAxisAlignment.spaceBetween,
                              children: [
                                Text('${_index + 1} من ${items.length}'),
                                Text(
                                    '${_kindLabels[item['kind']] ?? ''} — ${item['reason'] ?? ''}'),
                                Text(
                                    'صح: ${_answers.where((a) => a['_ok'] == true).length}'),
                              ],
                            ),
                            const SizedBox(height: RafiqTokens.s2),
                            LinearProgressIndicator(
                              value: (_index + (_revealed ? 1 : 0)) /
                                  items.length,
                              minHeight: 10,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            const SizedBox(height: RafiqTokens.s4),
                            if (item['kind'] == 'question')
                              B2Question(
                                prompt: item['prompt']?.toString() ?? '',
                                options: asStrList(item['options']),
                                value: _revealed
                                    ? _correctAnswer
                                    : '',
                                onPick: _revealed
                                    ? null
                                    : (v) => _record(v),
                              ),
                            if (item['kind'] == 'word') ...[
                              B2Card(
                                child: Column(
                                  children: [
                                    if ((item['emoji']?.toString() ?? '')
                                        .isNotEmpty)
                                      Text(item['emoji'].toString(),
                                          style: const TextStyle(
                                              fontSize: 36)),
                                    Directionality(
                                      textDirection: TextDirection.ltr,
                                      child: Text(
                                          item['word']?.toString() ?? '',
                                          style: const TextStyle(
                                              fontSize: 30,
                                              fontWeight: FontWeight.w900)),
                                    ),
                                    const Text('يعني إيه؟'),
                                  ],
                                ),
                              ),
                              const SizedBox(height: RafiqTokens.s3),
                              for (final opt in asStrList(item['options']))
                                Padding(
                                  padding: const EdgeInsets.only(
                                      bottom: RafiqTokens.s2),
                                  child: SizedBox(
                                    width: double.infinity,
                                    child: OutlinedButton(
                                      onPressed: _revealed
                                          ? null
                                          : () => _record(opt),
                                      style: OutlinedButton.styleFrom(
                                        padding: const EdgeInsets.all(
                                            RafiqTokens.s3),
                                        side: BorderSide(
                                          color: _revealed &&
                                                  opt ==
                                                      item['meaning_ar']
                                              ? RafiqTokens.teal
                                              : Theme.of(context)
                                                  .colorScheme
                                                  .outline,
                                          width: 2,
                                        ),
                                      ),
                                      child: Text(opt),
                                    ),
                                  ),
                                ),
                            ],
                            if (item['kind'] == 'times') ...[
                              B2Card(
                                child: Center(
                                  child: Directionality(
                                    textDirection: TextDirection.ltr,
                                    child: Text(
                                        '${asInt(item['a'])} × ${asInt(item['b'])} = ؟',
                                        style: const TextStyle(
                                            fontSize: 34,
                                            fontWeight: FontWeight.w900)),
                                  ),
                                ),
                              ),
                              const SizedBox(height: RafiqTokens.s3),
                              Wrap(
                                spacing: 10,
                                runSpacing: 10,
                                children: [
                                  for (final opt in (item['options'] is List
                                      ? (item['options'] as List)
                                      : []))
                                    SizedBox(
                                      width: 150,
                                      child: OutlinedButton(
                                        onPressed: _revealed
                                            ? null
                                            : () => _record('$opt',
                                                givenNum:
                                                    (opt as num?) ??
                                                        num.tryParse('$opt')),
                                        style: OutlinedButton.styleFrom(
                                          padding: const EdgeInsets.all(
                                              RafiqTokens.s4),
                                          side: BorderSide(
                                            color: _revealed &&
                                                    '$opt' == _correctAnswer
                                                ? RafiqTokens.teal
                                                : Theme.of(context)
                                                    .colorScheme
                                                    .outline,
                                            width: 2,
                                          ),
                                        ),
                                        child: Text('$opt',
                                            style: const TextStyle(
                                                fontSize: 22,
                                                fontWeight: FontWeight.w800)),
                                      ),
                                    ),
                                ],
                              ),
                            ],
                            if (_revealed) ...[
                              const SizedBox(height: RafiqTokens.s3),
                              B2Card(
                                child: Text(
                                  _lastCorrect
                                      ? 'صح! برافو 👏'
                                      : 'الصح: $_correctAnswer',
                                  style: TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: _lastCorrect
                                          ? RafiqTokens.teal
                                          : RafiqTokens.danger),
                                ),
                              ),
                              const SizedBox(height: RafiqTokens.s3),
                              Align(
                                alignment: AlignmentDirectional.centerEnd,
                                child: FilledButton(
                                  onPressed: _next,
                                  child: Text(_index + 1 >= items.length
                                      ? 'خلّص المراجعة'
                                      : 'اللي بعده'),
                                ),
                              ),
                            ],
                          ],
                        ),
    );
  }
}

// ---------------------------------------------------------------------------

class ExamTomorrowScreen extends StatefulWidget {
  const ExamTomorrowScreen({super.key, required this.api});
  final Api api;

  @override
  State<ExamTomorrowScreen> createState() => _ExamTomorrowScreenState();
}

class _ExamTomorrowScreenState extends State<ExamTomorrowScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  final Set<int> _done = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await widget.api.getJson('/api/learn/exam-tomorrow');
      if (!mounted) return;
      setState(() => _data = d);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  static IconData _icon(String kind) => switch (kind) {
        'mistake' => Icons.note_alt_rounded,
        'word' => Icons.auto_awesome_rounded,
        'unit' => Icons.menu_book_rounded,
        'rest' => Icons.coffee_rounded,
        'mock' => Icons.timer_rounded,
        _ => Icons.menu_book_rounded,
      };

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final exam = asMap(data?['exam']);
    final steps = asMapList(data?['steps']);
    return Scaffold(
      appBar: AppBar(title: const Text('وضع امتحان الغد')),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : data == null
              ? const B2Loading()
              : ListView(
                  padding: const EdgeInsets.all(RafiqTokens.s4),
                  children: [
                    Text(
                      exam.isEmpty
                          ? 'خطة مركزة من أضعف نقاطك بس — أخطاءك وكلماتك الضعيفة وأضعف وحداتك.'
                          : asInt(exam['daysLeft']) <= 1
                              ? 'امتحان ${exam['subjectName']} ${asInt(exam['daysLeft']) == 0 ? 'النهارده' : 'بكره'} — دي خطة الليلة من أضعف نقاطك بس، من غير زحمة.'
                              : 'أقرب امتحان: ${exam['subjectName']} بعد ${asInt(exam['daysLeft'])} أيام — دي خطة مركزة من أضعف نقاطك.',
                    ),
                    const SizedBox(height: RafiqTokens.s3),
                    B2Card(
                      child: Row(
                        children: [
                          const Icon(Icons.alarm_rounded,
                              color: RafiqTokens.marigold),
                          const SizedBox(width: RafiqTokens.s2),
                          Expanded(
                            child: Text(
                                'الخطة كلها ${asInt(data['totalMinutes'])} دقيقة — وبعدها نام بدري، النوم جزء من المذاكرة.',
                                style: const TextStyle(
                                    fontWeight: FontWeight.w800)),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: RafiqTokens.s3),
                    for (var i = 0; i < steps.length; i++)
                      Padding(
                        padding:
                            const EdgeInsets.only(bottom: RafiqTokens.s3),
                        child: Opacity(
                          opacity: _done.contains(i) ? 0.6 : 1,
                          child: B2Card(
                            child: Row(
                              children: [
                                Icon(_icon(steps[i]['kind']?.toString() ?? ''),
                                    color: RafiqTokens.cobalt),
                                const SizedBox(width: RafiqTokens.s3),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        steps[i]['title']?.toString() ?? '',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w800,
                                          decoration: _done.contains(i)
                                              ? TextDecoration.lineThrough
                                              : null,
                                        ),
                                      ),
                                      Text(
                                          '${steps[i]['detail'] ?? ''} · ${asInt(steps[i]['minutes'])} دقيقة'),
                                    ],
                                  ),
                                ),
                                OutlinedButton(
                                  onPressed: () => setState(() {
                                    if (_done.contains(i)) {
                                      _done.remove(i);
                                    } else {
                                      _done.add(i);
                                    }
                                  }),
                                  child: Text(
                                      _done.contains(i) ? 'تمام ✓' : 'خلصت'),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    const Text(
                      'ملحوظة: زرار «ابدأ» لكل خطوة في الويب بيودي لشاشتها (دفتر الأخطاء/المراجعة/امتحان تجريبي) — هنا بتعلّم الخطوة خلصت بس، والشاشات نفسها موجودة في «حسابي».',
                      style: TextStyle(fontSize: 12),
                    ),
                  ],
                ),
    );
  }
}
