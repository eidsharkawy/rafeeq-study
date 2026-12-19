import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// عميل APIs رفيق اللايف — نفس العقود الحالية بالظبط، بدون أي تغيير خادمي.
/// المصادقة: كوكيز بيحطها السيرفر (rafeeq_student_session httpOnly).
/// - على الويب: المتصفح بيخزن/يبعت الكوكيز تلقائيًا (same-origin).
/// - على الموبايل: بنخزن الكوكيز من Set-Cookie ونبعتها يدويًا (cookie jar بسيط).
class Api {
  static const String base = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'https://study.claimer.cc',
  );

  final http.Client _client = http.Client();
  final Map<String, String> _cookies = {};
  bool _cookiesLoaded = false;

  Uri _u(String path, [Map<String, String>? query]) =>
      Uri.parse('$base$path').replace(queryParameters: query);

  Future<void> _loadCookies() async {
    if (kIsWeb || _cookiesLoaded) return;
    _cookiesLoaded = true;
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString('cookie_jar');
    if (raw != null) {
      _cookies.addAll(Map<String, String>.from(jsonDecode(raw) as Map));
    }
  }

  Future<void> _saveCookies() async {
    if (kIsWeb) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('cookie_jar', jsonEncode(_cookies));
  }

  void _absorbCookies(http.Response res) {
    if (kIsWeb) return;
    final header = res.headers['set-cookie'];
    if (header == null) return;
    // فصل الكوكيز المتعددة مع الحفاظ على فاصلات التواريخ داخل expires.
    final parts = header.split(RegExp(r',\s*(?=[A-Za-z0-9_\-]+=)'));
    for (final part in parts) {
      final first = part.split(';').first;
      final eq = first.indexOf('=');
      if (eq <= 0) continue;
      final name = first.substring(0, eq).trim();
      final value = first.substring(eq + 1).trim();
      if (value.isEmpty || part.contains('Max-Age=0')) {
        _cookies.remove(name);
      } else {
        _cookies[name] = value;
      }
    }
    _saveCookies();
  }

  Map<String, String> _headers([Map<String, String>? extra]) {
    final h = <String, String>{'Accept': 'application/json'};
    if (!kIsWeb && _cookies.isNotEmpty) {
      h['Cookie'] =
          _cookies.entries.map((e) => '${e.key}=${e.value}').join('; ');
    }
    if (extra != null) h.addAll(extra);
    return h;
  }

  Future<http.Response> _get(String path, [Map<String, String>? query]) async {
    await _loadCookies();
    final res = await _client.get(_u(path, query), headers: _headers());
    _absorbCookies(res);
    return res;
  }

  Future<http.Response> _postJson(String path, Map<String, dynamic> body) async {
    await _loadCookies();
    final res = await _client.post(
      _u(path),
      headers: _headers({'Content-Type': 'application/json'}),
      body: jsonEncode(body),
    );
    _absorbCookies(res);
    return res;
  }

  Future<http.Response> _putJson(String path, Map<String, dynamic> body) async {
    await _loadCookies();
    final res = await _client.put(
      _u(path),
      headers: _headers({'Content-Type': 'application/json'}),
      body: jsonEncode(body),
    );
    _absorbCookies(res);
    return res;
  }

  Future<http.Response> _patchJson(
      String path, Map<String, dynamic> body) async {
    await _loadCookies();
    final res = await _client.patch(
      _u(path),
      headers: _headers({'Content-Type': 'application/json'}),
      body: jsonEncode(body),
    );
    _absorbCookies(res);
    return res;
  }

  static Map<String, dynamic> _decode(http.Response res) {
    final text = utf8.decode(res.bodyBytes);
    if (text.isEmpty) return {};
    final data = jsonDecode(text);
    return data is Map<String, dynamic> ? data : {};
  }

  // ---------- المصادقة ----------

  /// بيرجع خريطة الجلسة (فيها student أو null) أو null لو مفيش جلسة.
  Future<Map<String, dynamic>?> session() async {
    try {
      final res = await _get('/api/auth/student');
      if (res.statusCode != 200) return null;
      final data = _decode(res);
      if (data['studentAuthenticated'] == true && data['student'] is Map) {
        return Map<String, dynamic>.from(data['student'] as Map);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<({Map<String, dynamic>? student, String? error})> login(
    String username,
    String password,
  ) async {
    final res = await _postJson('/api/auth/student', {
      'username': username,
      'password': password,
    });
    final data = _decode(res);
    if (res.statusCode == 200 && data['student'] is Map) {
      return (
        student: Map<String, dynamic>.from(data['student'] as Map),
        error: null,
      );
    }
    return (student: null, error: data['error']?.toString() ?? 'تعذر تسجيل الدخول');
  }

  Future<void> logout() async {
    try {
      await _postJson('/api/auth/student', {'action': 'logout'});
    } catch (_) {}
    _cookies.clear();
    await _saveCookies();
  }

  // ---------- البيانات ----------

  Future<List<Map<String, dynamic>>> folders() async {
    final res = await _get('/api/folders');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    final data = _decode(res);
    final list = data['folders'];
    if (list is List) {
      return list.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    }
    return [];
  }

  /// حزمة مجلد: {folder, children, questions, ...}
  Future<Map<String, dynamic>> folderBundle(String id) async {
    final res = await _get('/api/folders/$id');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    return _decode(res);
  }

  Future<Map<String, dynamic>?> gamification() async {
    try {
      final res = await _get('/api/gamification');
      if (res.statusCode != 200) return null;
      final data = _decode(res);
      final s = data['summary'];
      return s is Map ? Map<String, dynamic>.from(s) : null;
    } catch (_) {
      return null;
    }
  }

  Future<List<Map<String, dynamic>>> questions(String folderId) async {
    final res = await _get('/api/questions', {'folderId': folderId});
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    final data = _decode(res);
    final list = data['questions'];
    if (list is List) {
      return list.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    }
    return [];
  }

  /// التصحيح خادمي: بنبعت نص الإجابة بس، والسيرفر بيرجع الصح والشرح.
  Future<({bool correct, String correctAnswer, String explanation})> answer(
    String questionId,
    String answerText,
  ) async {
    final res = await _postJson('/api/learn/answer', {
      'id': questionId,
      'answer': answerText,
    });
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return (
      correct: data['correct'] == true,
      correctAnswer: data['correct_answer']?.toString() ?? '',
      explanation: data['explanation_ar']?.toString() ?? '',
    );
  }

  /// تحويل مسار نسبي من الـAPI (زي cover_url) لرابط كامل.
  String resolveUrl(String path) =>
      path.startsWith('http') ? path : '$base$path';

  /// هيدرز الصور المحمية بالكوكيز (على الويب المتصفح بيبعتها تلقائيًا).
  Map<String, String> imageHeaders() {
    if (kIsWeb || _cookies.isEmpty) return const {};
    return {
      'Cookie': _cookies.entries.map((e) => '${e.key}=${e.value}').join('; '),
    };
  }

  // ---------- المكتبة ----------

  Future<List<Map<String, dynamic>>> books() async {
    final res = await _get('/api/books');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    final data = _decode(res);
    final list = data['books'];
    if (list is List) {
      return list
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
    }
    return [];
  }

  // ---------- مراجعة اليوم ----------

  /// جلسة مراجعة اليوم كاملة: {items, summary, sessionXp}
  Future<Map<String, dynamic>> dailyReview() async {
    final res = await _get('/api/learn/daily');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    return _decode(res);
  }

  Future<Map<String, dynamic>> dailySummary() async {
    final res = await _get('/api/learn/daily', {'summary': '1'});
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    final data = _decode(res);
    final s = data['summary'];
    return s is Map ? Map<String, dynamic>.from(s) : {};
  }

  /// تسجيل إجابة عنصر مراجعة واحد — التصحيح خادمي ما عدا البطاقات
  /// (تقييم ذاتي بطبيعتها زي الويب بالظبط).
  Future<({bool correct, String correctAnswer, String explanation})>
      dailyAnswer({
    required String type,
    required String id,
    String? answer,
    bool? selfCorrect,
  }) async {
    final body = <String, dynamic>{'type': type, 'id': id};
    if (type == 'card') {
      body['correct'] = selfCorrect == true;
    } else {
      body['answer'] = answer ?? '';
    }
    final res = await _postJson('/api/learn/daily', body);
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return (
      correct: data['correct'] == true,
      correctAnswer: data['correct_answer']?.toString() ?? '',
      explanation: data['explanation_ar']?.toString() ?? '',
    );
  }

  /// إنهاء جلسة المراجعة: السيرفر بيعيد حساب النتيجة من الإجابات نفسها
  /// ويدي XP الجلسة مرة واحدة (submission_key للـidempotency).
  Future<Map<String, dynamic>> dailyFinish(
    List<Map<String, dynamic>> answers,
    int durationSec,
    String submissionKey,
  ) async {
    final res = await _postJson('/api/learn/daily/finish', {
      'answers': answers,
      'duration_sec': durationSec,
      'submission_key': submissionKey,
    });
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  // ---------- بنك الأخطاء ----------

  /// دفتر الأخطاء كامل: {open, mastered, openCount, masteredCount, recovery}
  Future<Map<String, dynamic>> mistakes() async {
    final res = await _get('/api/learn/mistakes');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    return _decode(res);
  }

  /// إجابة سؤال من بنك الأخطاء — السيرفر بيحكم ويرجع الحالة الجديدة
  /// (open/mastered) وعدد المفتوح والمُتقن والنقط المسترجعة.
  Future<
      ({
        bool correct,
        String correctAnswer,
        String status,
        int correctStreak,
        int openCount,
        int masteredCount,
        int recoveredPoints,
      })> mistakeAnswer(String questionId, String answer) async {
    final res = await _postJson('/api/learn/mistakes', {
      'questionId': questionId,
      'answer': answer,
    });
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return (
      correct: data['correct'] == true,
      correctAnswer: data['correctAnswer']?.toString() ?? '',
      status: data['status']?.toString() ?? 'open',
      correctStreak: (data['correctStreak'] as num?)?.toInt() ?? 0,
      openCount: (data['openCount'] as num?)?.toInt() ?? 0,
      masteredCount: (data['masteredCount'] as num?)?.toInt() ?? 0,
      recoveredPoints: (data['recoveredPoints'] as num?)?.toInt() ?? 0,
    );
  }

  // ---------- الصوت ----------

  /// رابط TTS الحالي (Phonon للعربي). التشغيل بيتم بمشغّل ميديا قياسي
  /// (just_audio → عنصر <audio> على الويب) عشان صوت iOS ما يتكتمش.
  String ttsUrl(String text) {
    final trimmed = text.trim();
    final isArabic = RegExp(r'[\u0600-\u06FF]').hasMatch(trimmed);
    return _u('/api/tts', {
      'text': trimmed.length > 260 ? trimmed.substring(0, 260) : trimmed,
      'accent': isArabic ? 'ar-EG' : 'en-US',
      'kind': 'instruction',
    }).toString();
  }

  // ---------- الدفعة الثالثة: تقدم/سجلي/إعدادات ----------

  /// إعدادات عرض الطالب الخام من `/api/display-prefs` (أو null عند الفشل).
  Future<Map<String, dynamic>?> displayPrefs() async {
    try {
      final res = await _get('/api/display-prefs');
      if (res.statusCode != 200) return null;
      return _decode(res);
    } catch (_) {
      return null;
    }
  }

  /// حفظ جزئي لإعدادات العرض — بيرجع الـprefs الكاملة بعد الحفظ.
  Future<Map<String, dynamic>?> saveDisplayPrefs(
      Map<String, dynamic> patch) async {
    final res = await _putJson('/api/display-prefs', patch);
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  /// تعديل بروفايل الطالب نفسه (gender / birth_date / appearance).
  /// بيرجع child المحدث.
  Future<Map<String, dynamic>> patchMe(Map<String, dynamic> body) async {
    final res = await _patchJson('/api/children/me', body);
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    final child = data['child'];
    return child is Map ? Map<String, dynamic>.from(child) : data;
  }

  /// سجلي: {child, summary, entries[]} — لحد 300 عنصر، الفلترة عند العميل.
  Future<Map<String, dynamic>> studentHistory() async {
    final res = await _get('/api/student-history');
    if (res.statusCode != 200) {
      throw ApiException(
          res.statusCode, _decode(res)['error']?.toString());
    }
    return _decode(res);
  }

  /// اختيار كتبي: {childId, groups[{subjectType,label,books[]}]}
  Future<Map<String, dynamic>> myBooks() async {
    final res = await _get('/api/my-books');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    return _decode(res);
  }

  Future<void> setBookSelected(String kind, String id, bool selected) async {
    final res = await _postJson('/api/my-books', {
      'kind': kind,
      'id': id,
      'selected': selected,
    });
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
  }

  /// تسجيل جلسة تدريب عند إنهائها — السيرفر بيعيد حساب النتيجة والـXP
  /// من الإجابات نفسها (أي score مرسل بيتجاهل).
  Future<Map<String, dynamic>> recordPractice({
    required String folderId,
    required String mode,
    required List<Map<String, dynamic>> answers,
    required int durationSec,
    required String setKey,
  }) async {
    final res = await _postJson('/api/practice', {
      'folder_id': folderId,
      'mode': mode,
      'answers': answers,
      'answers_complete': true,
      'duration_sec': durationSec,
      'set_key': setKey,
    });
    final data = _decode(res);
    if (res.statusCode != 200 && res.statusCode != 201) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  // ---------- الدفعة الثالثة: تحدي اليوم ----------

  /// Hub تحديات اليوم + لوحة نقاط التحديات (week_points/total_points —
  /// رقم مختلف عن «نتيجة الأسبوع /100»).
  Future<Map<String, dynamic>> challengesHub() async {
    final res = await _get('/api/learn/challenges');
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  /// استدعاء جلسة تحدي واحد: من غير action = بدء/استئناف، وإلا
  /// check/save/submit بنفس الراوت.
  Future<Map<String, dynamic>> challengeCall(
    String id, [
    Map<String, dynamic> body = const {},
  ]) async {
    final res = await _postJson('/api/learn/challenges/$id', body);
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  // ---------- الدفعة الثالثة: خطة المذاكرة ----------

  /// خطة اليوم للطالب: {plan: TodayPayload | null}
  Future<Map<String, dynamic>> planToday() async {
    final res = await _get('/api/plan/today');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    return _decode(res);
  }

  // ---------- الدفعة الثالثة: مؤقت التركيز ----------

  Future<Map<String, dynamic>> focusStats() async {
    final res = await _get('/api/learn/focus-timer');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    return _decode(res);
  }

  Future<Map<String, dynamic>> focusCall(Map<String, dynamic> body) async {
    final res = await _postJson('/api/learn/focus-timer', body);
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  // ---------- الدفعة الثالثة: الشرف وتحدي العيلة ----------

  /// لوحة الشرف: {weekFrom, weekTo, children[]} مرتبة بنتيجة الأسبوع /100.
  Future<Map<String, dynamic>> honor() async {
    final res = await _get('/api/learn/honor');
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  /// تجهيز إعلان الفائز الصوتي (Phonon بس): 200 ready مع key،
  /// أو 202 pending — مفيش بديل صوت روبوت أبدًا.
  Future<({bool ready, String? key})> honorVoicePrepare() async {
    final res = await _postJson('/api/learn/honor-voice', {});
    final data = _decode(res);
    // الرد الفعلي: {state:"ready", cacheKey, ...} — و202/pending عند التجهيز.
    final k = data['cacheKey'] ?? data['key'];
    if (res.statusCode == 200 && data['state'] == 'ready' && k != null) {
      return (ready: true, key: k.toString());
    }
    if (res.statusCode == 202 || data['state'] == 'pending') {
      return (ready: false, key: null);
    }
    throw ApiException(res.statusCode, data['error']?.toString());
  }

  String honorVoiceUrl(String key) =>
      _u('/api/learn/honor-voice', {'key': key}).toString();

  /// تحدي العيلة الأسبوعي: {me, current, previous, ...}
  Future<Map<String, dynamic>> familyChallenge() async {
    final res = await _get('/api/family-challenge');
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  /// اختيار البطل لجائزته بعد انتهاء الأسبوع (مرة واحدة نهائية).
  Future<Map<String, dynamic>> familyChoose(
      String weekKey, String option) async {
    final res = await _postJson('/api/family-challenge', {
      'action': 'choose',
      'weekKey': weekKey,
      'option': option,
    });
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  // ---------- لوحة ولي الأمر (الدفعة: قسم ١٠ + دخول PIN من قسم ١) ----------

  Future<http.Response> _delete(String path) async {
    await _loadCookies();
    final res = await _client.delete(_u(path), headers: _headers());
    _absorbCookies(res);
    return res;
  }

  /// GET عام بيرجع فكّ JSON أو بيرمي ApiException.
  Future<Map<String, dynamic>> getJson(String path,
      [Map<String, String>? query]) async {
    final res = await _get(path, query);
    final data = _decode(res);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  Future<Map<String, dynamic>> postJson2(
      String path, Map<String, dynamic> body) async {
    final res = await _postJson(path, body);
    final data = _decode(res);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  Future<Map<String, dynamic>> patchJson2(
      String path, Map<String, dynamic> body) async {
    final res = await _patchJson(path, body);
    final data = _decode(res);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  Future<Map<String, dynamic>> putJson2(
      String path, Map<String, dynamic> body) async {
    final res = await _putJson(path, body);
    final data = _decode(res);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  Future<void> deleteJson(String path) async {
    final res = await _delete(path);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(
          res.statusCode, _decode(res)['error']?.toString());
    }
  }

  /// حالة ولي الأمر + الأعلام: {authenticated, isOwner, pinConfigured,
  /// googleAuthConfigured, ttsAccent, parentQuizzesEnabled,
  /// studyPlanEnabled, teacherClassesEnabled, parent:{...}}
  Future<Map<String, dynamic>> parentState() async {
    final res = await _get('/api/auth/parent');
    if (res.statusCode != 200) throw ApiException(res.statusCode);
    return _decode(res);
  }

  Future<void> parentPinLogin(String pin) async {
    final res = await _postJson('/api/auth/parent', {'pin': pin});
    final data = _decode(res);
    if (res.statusCode != 200) {
      throw ApiException(res.statusCode,
          data['error']?.toString() ?? 'رمز PIN غير صحيح');
    }
  }

  Future<void> parentLogout() async {
    try {
      await _postJson('/api/auth/parent', {'action': 'logout'});
    } catch (_) {}
  }

  /// أطفال ولي الأمر + الطفل النشط: {children[], activeChildId}
  Future<Map<String, dynamic>> parentChildren() =>
      getJson('/api/children');

  Future<void> selectChild(String childId) async {
    await postJson2('/api/children/select', {'childId': childId});
  }


  // ---------- الدفعة ٢: امتحانات/كويزات/واجب ----------

  /// POST multipart (رفع صور الواجب / تصحيح بصور) — نفس الكوكيز.
  Future<Map<String, dynamic>> postMultipart(
    String path, {
    Map<String, String> fields = const {},
    List<http.MultipartFile> files = const [],
  }) async {
    await _loadCookies();
    final req = http.MultipartRequest('POST', _u(path));
    req.headers.addAll(_headers());
    req.fields.addAll(fields);
    req.files.addAll(files);
    final streamed = await _client.send(req);
    final res = await http.Response.fromStream(streamed);
    _absorbCookies(res);
    final data = _decode(res);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiException(res.statusCode, data['error']?.toString());
    }
    return data;
  }

  /// طابور إرسال الامتحان عند انقطاع النت: بنحفظ (examId + الإجابات +
  /// نفس submission_key بتاع الويب `exam-submit-<id>`) في
  /// SharedPreferences، وإعادة المحاولة بنفس المفتاح آمنة — السيرفر
  /// بيرجع النتيجة الأولى ومفيش XP مكرر (idempotency خادمي).
  /// ملحوظة: التنظيف التلقائي الكامل للطابور عند رجوع النت لسه في
  /// دفعة الأوفلاين (٦)؛ هنا إعادة المحاولة يدوية من شاشة الامتحانات.
  static const String _outboxKey = 'exam_outbox_v1';

  Future<List<Map<String, dynamic>>> pendingExamSubmits() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_outboxKey);
    if (raw == null) return [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        return list
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
      }
    } catch (_) {}
    return [];
  }

  Future<void> _saveOutbox(List<Map<String, dynamic>> items) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_outboxKey, jsonEncode(items));
  }

  Future<void> queueExamSubmit(
      String examId, Map<String, dynamic> answers, String key) async {
    final items = await pendingExamSubmits();
    items.removeWhere((e) => e['examId'] == examId);
    items.add({'examId': examId, 'answers': answers, 'submission_key': key});
    await _saveOutbox(items);
  }

  Future<void> dropExamSubmit(String examId) async {
    final items = await pendingExamSubmits();
    items.removeWhere((e) => e['examId'] == examId);
    await _saveOutbox(items);
  }

  /// تسليم امتحان تجريبي/محاكي: نجاح = بيرجع رد السيرفر، فشل شبكة =
  /// بيتحط في الطابور وبيرمي ApiException(0).
  Future<Map<String, dynamic>> submitExam(
      String examId, Map<String, dynamic> answers, String key) async {
    try {
      final data = await postJson2('/api/learn/exam/$examId', {
        'answers': answers,
        'submission_key': key,
      });
      await dropExamSubmit(examId);
      return data;
    } on ApiException catch (e) {
      if (e.statusCode >= 400 && e.statusCode < 500) rethrow;
      await queueExamSubmit(examId, answers, key);
      throw ApiException(0, 'مفيش نت — اتحفظ التسليم وهنبعتة أول ما ترجع');
    } catch (_) {
      await queueExamSubmit(examId, answers, key);
      throw ApiException(0, 'مفيش نت — اتحفظ التسليم وهنبعتة أول ما ترجع');
    }
  }

  String get apiBase => base;
}

class ApiException implements Exception {
  ApiException(this.statusCode, [this.message]);
  final int statusCode;
  final String? message;
  @override
  String toString() => message ?? 'خطأ في الاتصال ($statusCode)';
}
