import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

import '../api.dart';
import '../batch2_logic.dart';
import '../open_url.dart';
import '../theme.dart';
import 'batch2_common.dart';

/// حل الواجب (/homework + /homework/[id]) على `/api/homework` اللايف:
/// تصوير/اختيار صور أو صفحات من كتاب، استخراج أسئلة، حل موجّه مع رفيق
/// خطوة بخطوة أو حل منفرد + «صحّحلي»، والتعليق/الرسم على صورة الصفحة
/// بنفس تنسيق الويب ({v:1, pages:{...}} بإحداثيات معيّرة بعرض الصفحة).

class HomeworkListScreen extends StatefulWidget {
  const HomeworkListScreen({super.key, required this.api});
  final Api api;

  @override
  State<HomeworkListScreen> createState() => _HomeworkListScreenState();
}

class _HomeworkListScreenState extends State<HomeworkListScreen> {
  List<Map<String, dynamic>>? _sessions;
  String? _error;
  final List<XFile> _picked = [];
  bool _uploading = false;
  bool _showBooks = false;
  String _uploadError = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _sessions = null;
      _error = null;
    });
    try {
      final d = await widget.api.getJson('/api/homework');
      if (!mounted) return;
      setState(() => _sessions = asMapList(d['sessions']));
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<void> _pick(ImageSource source) async {
    final picker = ImagePicker();
    if (source == ImageSource.camera) {
      final f = await picker.pickImage(source: source, maxWidth: 1600);
      if (f != null && _picked.length < 4) setState(() => _picked.add(f));
    } else {
      final files = await picker.pickMultiImage(maxWidth: 1600);
      setState(() {
        _picked.addAll(files.take(4 - _picked.length));
        if (files.length > 4 - _picked.length) {
          _uploadError = 'أقصى حاجة ٤ صور للواجب الواحد';
        }
      });
    }
  }

  Future<void> _startFromPhotos() async {
    if (_picked.isEmpty || _uploading) return;
    setState(() {
      _uploading = true;
      _uploadError = '';
    });
    try {
      final files = <http.MultipartFile>[];
      for (final f in _picked) {
        final bytes = await f.readAsBytes();
        files.add(http.MultipartFile.fromBytes('images', bytes,
            filename: 'page.jpg'));
      }
      final d = await widget.api.postMultipart('/api/homework', files: files);
      final session = asMap(d['session']);
      if (!mounted) return;
      setState(() => _uploading = false);
      if (session.isEmpty) return;
      await Navigator.of(context).push(MaterialPageRoute(
          builder: (_) =>
              HomeworkSessionScreen(api: widget.api, id: session['id'].toString())));
      _load();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _uploading = false;
        _uploadError = e.toString();
      });
    }
  }

  Future<void> _startFromBook(String bookId, List<int> pages) async {
    setState(() {
      _uploading = true;
      _uploadError = '';
    });
    try {
      final d = await widget.api
          .postJson2('/api/homework', {'bookId': bookId, 'pages': pages});
      final session = asMap(d['session']);
      if (!mounted) return;
      setState(() => _uploading = false);
      if (session.isEmpty) return;
      await Navigator.of(context).push(MaterialPageRoute(
          builder: (_) =>
              HomeworkSessionScreen(api: widget.api, id: session['id'].toString())));
      _load();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _uploading = false;
        _uploadError = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final sessions = _sessions;
    return Scaffold(
      appBar: AppBar(title: const Text('حل الواجب')),
      body: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s4),
        children: [
          B2Card(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('صوّر الواجب ويلا نحلّه',
                    style:
                        TextStyle(fontSize: 20, fontWeight: FontWeight.w900)),
                const Text(
                    'صوّر صفحة الواجب، وبعدها اختار: تحلّه مع رفيق خطوة بخطوة، أو تحلّه لوحدك ورفيق يصحّحلك.'),
                const SizedBox(height: RafiqTokens.s4),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  FilledButton.icon(
                    onPressed: _picked.length >= 4 || _uploading
                        ? null
                        : () => _pick(ImageSource.camera),
                    icon: const Icon(Icons.photo_camera_rounded),
                    label: const Text('صوّر الصفحة'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _picked.length >= 4 || _uploading
                        ? null
                        : () => _pick(ImageSource.gallery),
                    icon: const Icon(Icons.image_rounded),
                    label: const Text('اختار من الصور'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _uploading
                        ? null
                        : () => setState(() => _showBooks = !_showBooks),
                    icon: const Icon(Icons.menu_book_rounded),
                    label: const Text('من الكتاب'),
                  ),
                ]),
                if (_picked.isNotEmpty) ...[
                  const SizedBox(height: RafiqTokens.s3),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    for (var i = 0; i < _picked.length; i++)
                      Chip(
                        label: Text('صفحة ${i + 1}'),
                        onDeleted: () => setState(() => _picked.removeAt(i)),
                      ),
                  ]),
                  const SizedBox(height: RafiqTokens.s3),
                  FilledButton.icon(
                    onPressed: _uploading ? null : _startFromPhotos,
                    icon: const Icon(Icons.auto_awesome_rounded),
                    label: Text(
                        _uploading ? 'رفيق بيقرا الواجب...' : 'يلا نبدأ'),
                  ),
                ],
                if (_uploadError.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: RafiqTokens.s2),
                    child: Text(_uploadError,
                        style: const TextStyle(color: RafiqTokens.danger)),
                  ),
              ],
            ),
          ),
          if (_showBooks) ...[
            const SizedBox(height: RafiqTokens.s4),
            _BookPicker(
                api: widget.api,
                busy: _uploading,
                onStart: _startFromBook),
          ],
          const SizedBox(height: RafiqTokens.s5),
          const Text('واجباتي',
              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
          const SizedBox(height: RafiqTokens.s2),
          if (_error != null)
            B2Error(message: _error!, onRetry: _load)
          else if (sessions == null)
            const B2Loading()
          else if (sessions.isEmpty)
            const B2Card(child: Text('لسه مفيش واجبات. صوّر أول واجب ✨'))
          else
            for (final s in sessions)
              Card(
                child: ListTile(
                  title: Text((s['title']?.toString() ?? '').isEmpty
                      ? 'واجب جديد'
                      : s['title'].toString()),
                  subtitle: Text(
                      '${(s['created_at']?.toString() ?? '').substring(0, 10)} • ${kHomeworkSubjects[s['subject']] ?? 'واجب'}${s['mode'] != null ? ' • ${s['mode'] == 'guided' ? 'حل مع رفيق' : 'حل لوحدي'}' : ''}${asInt(s['questions_count']) > 0 ? ' • ${asInt(s['questions_count'])} سؤال' : ''}'),
                  trailing: s['status'] == 'done' && s['score'] != null
                      ? Chip(label: Text('${asInt(s['score'])}%'))
                      : Chip(
                          label: Text(s['status'] == 'new'
                              ? 'مستني رفيق'
                              : 'كمّل')),
                  onTap: () async {
                    await Navigator.of(context).push(MaterialPageRoute(
                        builder: (_) => HomeworkSessionScreen(
                            api: widget.api, id: s['id'].toString())));
                    _load();
                  },
                ),
              ),
        ],
      ),
    );
  }
}

/// اختيار كتاب الواجب: كتاب من /api/books + أرقام صفحات (نفس عقد
/// POST /api/homework بصيغة JSON {bookId, pages}).
class _BookPicker extends StatefulWidget {
  const _BookPicker(
      {required this.api, required this.busy, required this.onStart});
  final Api api;
  final bool busy;
  final void Function(String bookId, List<int> pages) onStart;

  @override
  State<_BookPicker> createState() => _BookPickerState();
}

class _BookPickerState extends State<_BookPicker> {
  List<Map<String, dynamic>>? _books;
  String _bookId = '';
  final _pagesCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    widget.api.books().then((b) {
      if (!mounted) return;
      setState(() {
        _books = b;
        if (b.isNotEmpty) _bookId = b.first['id'].toString();
      });
    }).catchError((Object _) { if (mounted) setState(() => _books = []); });
  }

  @override
  void dispose() {
    _pagesCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final books = _books;
    return B2Card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('من الكتاب',
              style: TextStyle(fontWeight: FontWeight.w800)),
          const SizedBox(height: RafiqTokens.s2),
          if (books == null)
            const B2Loading()
          else if (books.isEmpty)
            const Text('مفيش كتب متاحة')
          else ...[
            DropdownButton<String>(
              value: _bookId.isEmpty ? null : _bookId,
              isExpanded: true,
              items: [
                for (final b in books)
                  DropdownMenuItem(
                    value: b['id'].toString(),
                    child: Text(
                        '${b['title'] ?? ''} (${asInt(b['page_count'])} صفحة)'),
                  ),
              ],
              onChanged: (v) => setState(() => _bookId = v ?? ''),
            ),
            TextField(
              controller: _pagesCtrl,
              keyboardType: TextInputType.text,
              decoration: const InputDecoration(
                labelText: 'أرقام الصفحات (مثال: 12,13,14)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: RafiqTokens.s3),
            FilledButton(
              onPressed: widget.busy || _bookId.isEmpty
                  ? null
                  : () {
                      final pages = _pagesCtrl.text
                          .split(RegExp(r'[,\s،]+'))
                          .map((s) => int.tryParse(s.trim()))
                          .whereType<int>()
                          .where((n) => n >= 1)
                          .toList();
                      if (pages.isEmpty) return;
                      widget.onStart(_bookId, pages);
                    },
              child: const Text('جهّز صفحات الكتاب'),
            ),
          ],
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------

class HomeworkSessionScreen extends StatefulWidget {
  const HomeworkSessionScreen({super.key, required this.api, required this.id});
  final Api api;
  final String id;

  @override
  State<HomeworkSessionScreen> createState() => _HomeworkSessionScreenState();
}

class _HomeworkSessionScreenState extends State<HomeworkSessionScreen> {
  Map<String, dynamic>? _session;
  String? _error;
  String _busy = '';
  String _actionError = '';
  bool _showPad = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  bool get _hasWriting => parseAnnPages(_session?['annotations'])
      .values
      .any((l) => l.isNotEmpty);

  Future<void> _load() async {
    try {
      final d = await widget.api.getJson('/api/homework/${widget.id}');
      if (!mounted) return;
      setState(() {
        _session = asMap(d['session']);
        _showPad = _hasWriting || _session?['mode'] == 'solo';
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    }
  }

  Future<bool> _act(String action,
      [Map<String, dynamic> extra = const {}]) async {
    setState(() {
      _busy = action;
      _actionError = '';
    });
    try {
      final d = await widget.api.postJson2('/api/homework/${widget.id}',
          {'action': action, ...extra});
      if (!mounted) return false;
      setState(() {
        if (d['session'] is Map) _session = asMap(d['session']);
        _busy = '';
        final msg = d['error'] ?? d['aiError'];
        if (msg != null) _actionError = msg.toString();
      });
      return d['error'] == null && d['aiError'] == null;
    } catch (e) {
      if (!mounted) return false;
      setState(() {
        _busy = '';
        _actionError = e.toString();
      });
      return false;
    }
  }

  List<Map<String, dynamic>> get _pageImages => asMapList(_session?['images'])
      .where((i) => i['kind'] == 'page')
      .toList();

  @override
  Widget build(BuildContext context) {
    final s = _session;
    return Scaffold(
      appBar: AppBar(title: const Text('الواجب')),
      body: _error != null
          ? B2Error(message: _error!, onRetry: _load)
          : s == null
              ? const B2Loading()
              : ListView(
                  padding: const EdgeInsets.all(RafiqTokens.s4),
                  children: [
                    B2Card(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Chip(
                              label: Text(
                                  '${kHomeworkSubjects[s['subject']] ?? 'واجب'}${s['mode'] != null ? ' • ${s['mode'] == 'guided' ? 'حل مع رفيق' : 'حل لوحدي'}' : ''}')),
                          Text(
                              (s['title']?.toString() ?? '').isEmpty
                                  ? 'واجب جديد'
                                  : s['title'].toString(),
                              style:
                                  Theme.of(context).textTheme.titleLarge),
                          Text((s['created_at']?.toString() ?? '')
                              .substring(0, 10)),
                          const SizedBox(height: RafiqTokens.s2),
                          Wrap(spacing: 8, children: [
                            for (final img in _pageImages)
                              InkWell(
                                onTap: () => openExternalUrl(widget.api
                                    .resolveUrl(
                                        '/api/homework/${s['id']}/image?i=${asInt(img['index'])}')),
                                child: Image.network(
                                  widget.api.resolveUrl(
                                      '/api/homework/${s['id']}/image?i=${asInt(img['index'])}'),
                                  headers: widget.api.imageHeaders(),
                                  width: 74,
                                  height: 96,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => const SizedBox(
                                      width: 74,
                                      height: 96,
                                      child: Icon(Icons.image_rounded)),
                                ),
                              ),
                          ]),
                        ],
                      ),
                    ),
                    if (_actionError.isNotEmpty)
                      Padding(
                        padding:
                            const EdgeInsets.only(top: RafiqTokens.s3),
                        child: B2Card(
                            child: Text(_actionError,
                                style: const TextStyle(
                                    color: RafiqTokens.danger))),
                      ),
                    if (_pageImages.isNotEmpty) ...[
                      const SizedBox(height: RafiqTokens.s4),
                      if (_showPad)
                        HomeworkAnnotator(
                          api: widget.api,
                          sessionId: s['id'].toString(),
                          pageIndexes: _pageImages
                              .map((i) => asInt(i['index']))
                              .toList(),
                          initial: s['annotations'],
                        )
                      else
                        OutlinedButton.icon(
                          onPressed: () => setState(() => _showPad = true),
                          icon: const Icon(Icons.draw_rounded),
                          label: const Text('اكتب وحل على الصفحة نفسها'),
                        ),
                    ],
                    const SizedBox(height: RafiqTokens.s4),
                    if (s['status'] == 'new')
                      B2Card(
                        child: Column(
                          children: [
                            const Text('صورة الواجب محفوظة ✅',
                                style: TextStyle(fontWeight: FontWeight.w800)),
                            const Text(
                                'رفيق لسه ما قراش الأسئلة. اضغط وهو يقراها.'),
                            const SizedBox(height: RafiqTokens.s3),
                            FilledButton.icon(
                              onPressed:
                                  _busy.isNotEmpty ? null : () => _act('extract'),
                              icon: const Icon(Icons.refresh_rounded),
                              label: Text(_busy == 'extract'
                                  ? 'رفيق بيقرا...'
                                  : 'حاول تاني'),
                            ),
                          ],
                        ),
                      ),
                    if (s['status'] == 'ready' && s['mode'] == null)
                      _ModeChoice(session: s, busy: _busy, act: _act),
                    if (s['status'] == 'ready' && s['mode'] == 'guided')
                      _GuidedView(
                          session: s, busy: _busy, act: _act),
                    if (s['status'] == 'ready' && s['mode'] == 'solo')
                      _SoloView(
                        api: widget.api,
                        session: s,
                        busy: _busy,
                        setBusy: (v) => setState(() => _busy = v),
                        act: _act,
                        hasWriting: _hasWriting,
                        onChecked: (next) => setState(() => _session = next),
                        onError: (e) => setState(() => _actionError = e),
                      ),
                    if (s['status'] == 'done') _ResultView(session: s),
                  ],
                ),
    );
  }
}

typedef _ActFn = Future<bool> Function(String,
    [Map<String, dynamic>]);

class _ModeChoice extends StatelessWidget {
  const _ModeChoice({required this.session, required this.busy, required this.act});
  final Map<String, dynamic> session;
  final String busy;
  final _ActFn act;

  @override
  Widget build(BuildContext context) {
    final questions = asMapList(session['questions']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('لقيت ${questions.length} سؤال. هتحلّهم إزاي؟',
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
        const SizedBox(height: RafiqTokens.s3),
        Row(
          children: [
            Expanded(
              child: FilledButton(
                onPressed: busy.isNotEmpty
                    ? null
                    : () => act('mode', {'mode': 'guided'}),
                child: const Text('حل مع رفيق'),
              ),
            ),
            const SizedBox(width: RafiqTokens.s3),
            Expanded(
              child: OutlinedButton(
                onPressed: busy.isNotEmpty
                    ? null
                    : () => act('mode', {'mode': 'solo'}),
                child: const Text('هحل لوحدي'),
              ),
            ),
          ],
        ),
        const SizedBox(height: RafiqTokens.s3),
        B2Card(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var i = 0; i < questions.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: RafiqTokens.s2),
                  child: Text('${i + 1}. ${questions[i]['text'] ?? ''}'),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _GuidedView extends StatefulWidget {
  const _GuidedView({required this.session, required this.busy, required this.act});
  final Map<String, dynamic> session;
  final String busy;
  final _ActFn act;

  @override
  State<_GuidedView> createState() => _GuidedViewState();
}

class _GuidedViewState extends State<_GuidedView> {
  int _current = -1;
  final _msgCtrl = TextEditingController();

  @override
  void dispose() {
    _msgCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final questions = asMapList(widget.session['questions']);
    if (questions.isEmpty) return const SizedBox.shrink();
    var current = _current;
    if (current < 0 || current >= questions.length) {
      current = questions.indexWhere(
          (q) => q['solved'] != true && q['revealed'] != true);
      if (current == -1) current = 0;
    }
    final q = questions[current];
    final thread = asMapList(q['thread']);
    final doneCount =
        questions.where((x) => x['solved'] == true || x['revealed'] == true).length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('حل مع رفيق — خلصت $doneCount من ${questions.length}',
            style: const TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: RafiqTokens.s2),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (var i = 0; i < questions.length; i++)
            ChoiceChip(
              label: Text('${i + 1}'),
              selected: i == current,
              onSelected: (_) => setState(() => _current = i),
            ),
        ]),
        const SizedBox(height: RafiqTokens.s3),
        B2Card(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(q['text']?.toString() ?? '',
                  style: const TextStyle(fontWeight: FontWeight.w800)),
              const Divider(),
              for (final turn in thread)
                Padding(
                  padding: const EdgeInsets.only(bottom: RafiqTokens.s2),
                  child: Align(
                    alignment: turn['role'] == 'kid'
                        ? AlignmentDirectional.centerStart
                        : AlignmentDirectional.centerEnd,
                    child: Container(
                      padding: const EdgeInsets.all(RafiqTokens.s3),
                      decoration: BoxDecoration(
                        color: turn['role'] == 'kid'
                            ? RafiqTokens.surface2Light
                            : RafiqTokens.teal.withOpacity(0.12),
                        borderRadius:
                            BorderRadius.circular(RafiqTokens.rSm),
                      ),
                      child: Text(turn['text']?.toString() ?? ''),
                    ),
                  ),
                ),
              if (q['solved'] == true)
                const Chip(label: Text('حليته بنفسك 👏'))
              else if (q['revealed'] == true)
                const Chip(label: Text('شفت الحل'))
              else if (thread.isEmpty)
                FilledButton.icon(
                  onPressed: widget.busy.isNotEmpty
                      ? null
                      : () => widget.act(
                          'guide', {'index': current, 'message': ''}),
                  icon: const Icon(Icons.auto_awesome_rounded),
                  label: Text(widget.busy == 'guide'
                      ? 'رفيق بيفكر...'
                      : 'يلا نحل السؤال ده مع رفيق'),
                )
              else ...[
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _msgCtrl,
                        decoration: const InputDecoration(
                          hintText: 'اكتب محاولتك...',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                    const SizedBox(width: RafiqTokens.s2),
                    FilledButton(
                      onPressed: widget.busy.isNotEmpty
                          ? null
                          : () async {
                              final text = _msgCtrl.text.trim();
                              if (text.isEmpty) return;
                              final ok = await widget.act('guide',
                                  {'index': current, 'message': text});
                              if (ok) _msgCtrl.clear();
                            },
                      child: const Text('ابعت'),
                    ),
                  ],
                ),
                const SizedBox(height: RafiqTokens.s2),
                OutlinedButton(
                  onPressed: widget.busy.isNotEmpty
                      ? null
                      : () => widget.act('reveal', {'index': current}),
                  child: const Text('وريني الحل'),
                ),
              ],
              if (q['solution'] is Map) ...[
                const Divider(),
                const Text('الحل:',
                    style: TextStyle(fontWeight: FontWeight.w800)),
                for (final step
                    in asStrList(asMap(q['solution'])['steps']))
                  Text('• $step'),
                Text('الإجابة: ${asMap(q['solution'])['final_answer'] ?? ''}',
                    style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: RafiqTokens.teal)),
              ],
            ],
          ),
        ),
        const SizedBox(height: RafiqTokens.s3),
        if (doneCount == questions.length)
          FilledButton.icon(
            onPressed:
                widget.busy.isNotEmpty ? null : () => widget.act('finish'),
            icon: const Icon(Icons.emoji_events_rounded),
            label: const Text('اختم الواجب'),
          ),
      ],
    );
  }
}

class _SoloView extends StatefulWidget {
  const _SoloView({
    required this.api,
    required this.session,
    required this.busy,
    required this.setBusy,
    required this.act,
    required this.hasWriting,
    required this.onChecked,
    required this.onError,
  });
  final Api api;
  final Map<String, dynamic> session;
  final String busy;
  final ValueChanged<String> setBusy;
  final _ActFn act;
  final bool hasWriting;
  final ValueChanged<Map<String, dynamic>> onChecked;
  final ValueChanged<String> onError;

  @override
  State<_SoloView> createState() => _SoloViewState();
}

class _SoloViewState extends State<_SoloView> {
  final Map<String, TextEditingController> _ctrls = {};
  final List<XFile> _photos = [];
  bool _useWriting = true;
  bool _checking = false;

  @override
  void initState() {
    super.initState();
    final answers = asMap(widget.session['answers']);
    for (final q in asMapList(widget.session['questions'])) {
      _ctrls['${asInt(q['index'])}'] = TextEditingController(
          text: answers['${asInt(q['index'])}']?.toString() ?? '');
    }
  }

  @override
  void dispose() {
    for (final c in _ctrls.values) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, String> _answers() => {
        for (final e in _ctrls.entries)
          if (e.value.text.trim().isNotEmpty) e.key: e.value.text,
      };

  Future<void> _saveAnswers() async {
    await widget.act('answers', {'answers': _answers()});
  }

  Future<void> _check() async {
    setState(() => _checking = true);
    widget.onError('');
    try {
      await _saveAnswers();
      final files = <http.MultipartFile>[];
      for (final f in _photos) {
        files.add(http.MultipartFile.fromBytes(
            'answerImages', await f.readAsBytes(),
            filename: 'answers.jpg'));
      }
      final d = await widget.api.postMultipart(
        '/api/homework/${widget.session['id']}/check',
        fields: {
          'answers': jsonEncode(_answers()),
          if (widget.hasWriting && _useWriting) 'useAnnotations': '1',
        },
        files: files,
      );
      if (d['session'] is Map) widget.onChecked(asMap(d['session']));
    } catch (e) {
      widget.onError(e.toString());
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final questions = asMapList(widget.session['questions']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('حل لوحدك — اكتب إجاباتك أو صوّر ورقة الحل',
            style: TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: RafiqTokens.s3),
        for (final q in questions)
          Padding(
            padding: const EdgeInsets.only(bottom: RafiqTokens.s3),
            child: B2Card(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${asInt(q['index']) + 1}. ${q['text'] ?? ''}',
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  if (asStrList(q['choices']).isNotEmpty)
                    Text(asStrList(q['choices']).join('  •  ')),
                  const SizedBox(height: RafiqTokens.s2),
                  for (final h in asStrList(q['hints_shown']))
                    Padding(
                      padding: const EdgeInsets.only(bottom: RafiqTokens.s1),
                      child: Text('💡 $h'),
                    ),
                  TextField(
                    controller: _ctrls['${asInt(q['index'])}'],
                    decoration: const InputDecoration(
                      hintText: 'إجابتك...',
                      border: OutlineInputBorder(),
                    ),
                    maxLines: 2,
                  ),
                  const SizedBox(height: RafiqTokens.s2),
                  Row(
                    children: [
                      if (asInt(q['hints_total']) > 0)
                        OutlinedButton.icon(
                          onPressed: widget.busy.isNotEmpty ||
                                  asStrList(q['hints_shown']).length >=
                                      asInt(q['hints_total'])
                              ? null
                              : () => widget.act(
                                  'hint', {'index': asInt(q['index'])}),
                          icon: const Icon(Icons.lightbulb_rounded, size: 18),
                          label: Text(
                              'تلميح (${asStrList(q['hints_shown']).length}/${asInt(q['hints_total'])})'),
                        ),
                      TextButton(
                        onPressed: widget.busy.isNotEmpty ? null : _saveAnswers,
                        child: const Text('احفظ إجاباتي'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        Wrap(spacing: 8, runSpacing: 8, children: [
          OutlinedButton.icon(
            onPressed: () async {
              final files =
                  await ImagePicker().pickMultiImage(maxWidth: 1600);
              setState(() => _photos.addAll(files.take(4 - _photos.length)));
            },
            icon: const Icon(Icons.photo_camera_rounded),
            label: Text('صوّر ورقة الحل (${_photos.length})'),
          ),
          if (widget.hasWriting)
            FilterChip(
              label: const Text('استخدم كتابتي على الصفحة'),
              selected: _useWriting,
              onSelected: (v) => setState(() => _useWriting = v),
            ),
        ]),
        const SizedBox(height: RafiqTokens.s3),
        FilledButton.icon(
          onPressed: _checking ? null : _check,
          icon: const Icon(Icons.check_circle_rounded),
          label: Text(_checking ? 'رفيق بيصحح...' : 'صحّحلي'),
        ),
      ],
    );
  }
}

class _ResultView extends StatelessWidget {
  const _ResultView({required this.session});
  final Map<String, dynamic> session;

  @override
  Widget build(BuildContext context) {
    final result = asMap(session['result']);
    final items = asMapList(result['items']);
    const verdicts = {
      'correct': ('صح ✓', RafiqTokens.teal),
      'partial': ('نص صح', RafiqTokens.marigold),
      'wrong': ('غلط ✗', RafiqTokens.danger),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        B2Card(
          child: Column(
            children: [
              Text('${asInt(session['score'])}%',
                  style: const TextStyle(
                      fontSize: 40, fontWeight: FontWeight.w900)),
              Text(
                  '${session['mode'] == 'guided' ? 'حل مع رفيق' : 'حل لوحدي'} • تلميحات: ${asInt(session['hints_used'])} • حلول اتشافت: ${asInt(session['solutions_shown'])}'),
              if ((result['summary']?.toString() ?? '').isNotEmpty)
                Text(result['summary'].toString(),
                    textAlign: TextAlign.center),
            ],
          ),
        ),
        const SizedBox(height: RafiqTokens.s3),
        for (final item in items)
          Padding(
            padding: const EdgeInsets.only(bottom: RafiqTokens.s2),
            child: B2Card(
              child: Row(
                children: [
                  Chip(
                      label: Text(
                          verdicts[item['verdict']]!.$1,
                          style: TextStyle(
                              color: verdicts[item['verdict']]!.$2,
                              fontWeight: FontWeight.w800))),
                  const SizedBox(width: RafiqTokens.s2),
                  Expanded(
                      child: Text(
                          'سؤال ${asInt(item['index']) + 1}: ${item['feedback'] ?? ''}')),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------

/// المعلّق على صورة الواجب: رسم حر (قلم/هايلايتر) + نص + مسح + تراجع،
/// بنفس ألوان وتنسيق الويب، وحفظ تلقائي بـaction=annotations.
/// الإحداثيات معيّرة بعرض الصفحة (x/y/w كلها «عرض صفحة») زي السيرفر.
class HomeworkAnnotator extends StatefulWidget {
  const HomeworkAnnotator({
    super.key,
    required this.api,
    required this.sessionId,
    required this.pageIndexes,
    required this.initial,
  });
  final Api api;
  final String sessionId;
  final List<int> pageIndexes;
  final dynamic initial;

  @override
  State<HomeworkAnnotator> createState() => _HomeworkAnnotatorState();
}

class _HomeworkAnnotatorState extends State<HomeworkAnnotator> {
  late Map<String, List<Map<String, dynamic>>> _pages;
  int _pagePos = 0;
  String _tool = 'pen'; // pen | hl | eraser | text
  String _color = '#1F242B';
  List<double>? _stroke;
  Timer? _saveTimer;
  String _saveState = '';

  static const _colors = {
    '#1F242B': Color(0xFF1F242B),
    '#2457A7': Color(0xFF2457A7),
    '#C93B3B': Color(0xFFC93B3B),
    '#146B5E': Color(0xFF146B5E),
  };

  @override
  void initState() {
    super.initState();
    _pages = parseAnnPages(widget.initial);
  }

  @override
  void dispose() {
    _saveTimer?.cancel();
    super.dispose();
  }

  int get _pageIdx => widget.pageIndexes[_pagePos];
  List<Map<String, dynamic>> get _items =>
      _pages['$_pageIdx'] ??= <Map<String, dynamic>>[];

  void _scheduleSave() {
    setState(() => _saveState = 'بيحفظ...');
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 700), () async {
      try {
        await widget.api.postJson2('/api/homework/${widget.sessionId}', {
          'action': 'annotations',
          'annotations': annotationsBody(_pages),
        });
        if (mounted) setState(() => _saveState = 'اتحفظ ✓');
      } catch (_) {
        if (mounted) setState(() => _saveState = 'معرفش يحفظ — جرّب تاني');
      }
    });
  }

  Future<void> _addText(Offset pos, double width) async {
    final ctrl = TextEditingController();
    final text = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('اكتب على الصفحة'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          maxLines: 3,
          decoration: const InputDecoration(border: OutlineInputBorder()),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('إلغاء')),
          FilledButton(
              onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
              child: const Text('حط النص')),
        ],
      ),
    );
    if (text == null || text.isEmpty || width <= 0) return;
    setState(() {
      _items.add({
        't': 'text',
        'c': _color,
        's': 0.035,
        'x': (pos.dx / width).clamp(-0.5, 1.5),
        'y': (pos.dy / width).clamp(-0.5, 3.0),
        'text': text,
      });
    });
    _scheduleSave();
  }

  void _eraseAt(Offset pos, double width) {
    final x = pos.dx / width;
    final y = pos.dy / width;
    const r = 0.03;
    setState(() {
      _items.removeWhere((it) {
        if (it['t'] == 'text') {
          final w = (it['text']?.toString().length ?? 0) *
              (it['s'] as num? ?? 0.035) *
              0.55;
          return x >= (it['x'] as num) - r &&
              x <= (it['x'] as num) + w + r &&
              y >= (it['y'] as num) - r &&
              y <= (it['y'] as num) + 0.06 + r;
        }
        final p = (it['p'] as List).cast<num>();
        for (var i = 0; i + 1 < p.length; i += 2) {
          final dx = x - p[i];
          final dy = y - p[i + 1];
          if (dx * dx + dy * dy <= r * r) return true;
        }
        return false;
      });
    });
    _scheduleSave();
  }

  @override
  Widget build(BuildContext context) {
    final pageIdx = _pageIdx;
    return B2Card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text('اكتب وحل على الصفحة نفسها',
                    style: TextStyle(fontWeight: FontWeight.w800)),
              ),
              Text(_saveState, style: const TextStyle(fontSize: 12)),
            ],
          ),
          const SizedBox(height: RafiqTokens.s2),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final t in const [
              ('pen', 'قلم', Icons.edit_rounded),
              ('hl', 'تظليل', Icons.highlight_rounded),
              ('text', 'نص', Icons.text_fields_rounded),
              ('eraser', 'ممحاة', Icons.auto_fix_off_rounded),
            ])
              ChoiceChip(
                avatar: Icon(t.$3, size: 16),
                label: Text(t.$2),
                selected: _tool == t.$1,
                onSelected: (_) => setState(() => _tool = t.$1),
              ),
            for (final e in _colors.entries)
              InkWell(
                onTap: () => setState(() => _color = e.key),
                child: Container(
                  width: 30,
                  height: 30,
                  decoration: BoxDecoration(
                    color: e.value,
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: _color == e.key
                          ? RafiqTokens.marigold
                          : Colors.transparent,
                      width: 3,
                    ),
                  ),
                ),
              ),
            IconButton(
              icon: const Icon(Icons.undo_rounded),
              tooltip: 'تراجع',
              onPressed: _items.isEmpty
                  ? null
                  : () {
                      setState(() => _items.removeLast());
                      _scheduleSave();
                    },
            ),
            IconButton(
              icon: const Icon(Icons.delete_sweep_rounded),
              tooltip: 'امسح الصفحة',
              onPressed: _items.isEmpty
                  ? null
                  : () {
                      setState(() => _items.clear());
                      _scheduleSave();
                    },
            ),
          ]),
          if (widget.pageIndexes.length > 1)
            Wrap(spacing: 6, children: [
              for (var i = 0; i < widget.pageIndexes.length; i++)
                ChoiceChip(
                  label: Text('صفحة ${i + 1}'),
                  selected: i == _pagePos,
                  onSelected: (_) => setState(() => _pagePos = i),
                ),
            ]),
          const SizedBox(height: RafiqTokens.s3),
          LayoutBuilder(builder: (context, constraints) {
            final w = constraints.maxWidth;
            return GestureDetector(
              onPanStart: (d) {
                if (_tool == 'text') {
                  _addText(d.localPosition, w);
                } else if (_tool == 'eraser') {
                  _eraseAt(d.localPosition, w);
                } else {
                  _stroke = [
                    d.localPosition.dx / w,
                    d.localPosition.dy / w,
                  ];
                }
              },
              onPanUpdate: (d) {
                if (_tool == 'eraser') {
                  _eraseAt(d.localPosition, w);
                } else if (_stroke != null) {
                  setState(() {
                    _stroke!.addAll(
                        [d.localPosition.dx / w, d.localPosition.dy / w]);
                  });
                }
              },
              onPanEnd: (_) {
                if (_stroke != null && _stroke!.length >= 2) {
                  final pts = _stroke!;
                  setState(() {
                    _items.add({
                      't': _tool,
                      'c': _tool == 'hl' ? kHighlightColor : _color,
                      'w': _tool == 'hl' ? 0.02 : 0.004,
                      'p': pts,
                    });
                    _stroke = null;
                  });
                  _scheduleSave();
                } else {
                  _stroke = null;
                }
              },
              child: Stack(
                children: [
                  Image.network(
                    widget.api.resolveUrl(
                        '/api/homework/${widget.sessionId}/image?i=$pageIdx'),
                    headers: widget.api.imageHeaders(),
                    width: w,
                    fit: BoxFit.fitWidth,
                    errorBuilder: (_, __, ___) => Container(
                      height: 300,
                      color: RafiqTokens.surface2Light,
                      child: const Center(child: Text('الصورة مش بتتحمل')),
                    ),
                  ),
                  Positioned.fill(
                    child: CustomPaint(
                      painter: _AnnPainter(
                        items: _items,
                        liveStroke: _stroke,
                        liveTool: _tool,
                        liveColor: _color,
                      ),
                    ),
                  ),
                ],
              ),
            );
          }),
          const SizedBox(height: RafiqTokens.s3),
          Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton.icon(
              onPressed: () => openExternalUrl(widget.api.resolveUrl(
                  '/api/homework/${widget.sessionId}/export?format=pdf')),
              icon: const Icon(Icons.picture_as_pdf_rounded),
              label: const Text('تصدير PDF بالكتابة'),
            ),
            OutlinedButton.icon(
              onPressed: () => openExternalUrl(widget.api.resolveUrl(
                  '/api/homework/${widget.sessionId}/export?format=png&i=$pageIdx')),
              icon: const Icon(Icons.image_rounded),
              label: const Text('تصدير الصفحة صورة'),
            ),
          ]),
        ],
      ),
    );
  }
}

class _AnnPainter extends CustomPainter {
  _AnnPainter(
      {required this.items,
      required this.liveStroke,
      required this.liveTool,
      required this.liveColor});
  final List<Map<String, dynamic>> items;
  final List<double>? liveStroke;
  final String liveTool;
  final String liveColor;

  Color _hex(String h) =>
      Color(int.parse(h.replaceFirst('#', 'FF'), radix: 16));

  void _drawStroke(Canvas canvas, Size size, Map<String, dynamic> it) {
    final p = (it['p'] as List).cast<num>();
    if (p.length < 2) return;
    final paint = Paint()
      ..color = _hex(it['c']?.toString() ?? '#1F242B')
      ..strokeWidth = ((it['w'] as num?)?.toDouble() ?? 0.004) * size.width
      ..strokeCap = it['t'] == 'hl' ? StrokeCap.butt : StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    if (it['t'] == 'hl') {
      paint.color = paint.color.withOpacity(0.38);
      paint.blendMode = BlendMode.multiply;
    }
    final path = Path()
      ..moveTo(p[0].toDouble() * size.width, p[1].toDouble() * size.width);
    for (var i = 2; i + 1 < p.length; i += 2) {
      path.lineTo(p[i].toDouble() * size.width, p[i + 1].toDouble() * size.width);
    }
    canvas.drawPath(path, paint);
  }

  @override
  void paint(Canvas canvas, Size size) {
    for (final it in items) {
      if (it['t'] == 'text') {
        final s = ((it['s'] as num?)?.toDouble() ?? 0.035) * size.width;
        final tp = TextPainter(
          text: TextSpan(
            text: it['text']?.toString() ?? '',
            style: TextStyle(
              color: _hex(it['c']?.toString() ?? '#1F242B'),
              fontSize: s,
              fontWeight: FontWeight.w700,
            ),
          ),
          textDirection: TextDirection.rtl,
        )..layout(maxWidth: size.width);
        tp.paint(
            canvas,
            Offset(((it['x'] as num?)?.toDouble() ?? 0) * size.width,
                ((it['y'] as num?)?.toDouble() ?? 0) * size.width));
      } else {
        _drawStroke(canvas, size, it);
      }
    }
    if (liveStroke != null && liveStroke!.length >= 4) {
      _drawStroke(canvas, size, {
        't': liveTool,
        'c': liveTool == 'hl' ? kHighlightColor : liveColor,
        'w': liveTool == 'hl' ? 0.02 : 0.004,
        'p': liveStroke,
      });
    }
  }

  @override
  bool shouldRepaint(covariant _AnnPainter old) => true;
}
