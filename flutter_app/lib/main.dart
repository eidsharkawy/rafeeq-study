import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'api.dart';
import 'prefs.dart';
import 'screens/home.dart';
import 'screens/login.dart';
import 'theme.dart';
import 'widgets.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const RafiqApp());
}

class RafiqApp extends StatefulWidget {
  const RafiqApp({super.key});

  @override
  State<RafiqApp> createState() => _RafiqAppState();
}

class _RafiqAppState extends State<RafiqApp> {
  final Api _api = Api();
  late final StudentPrefsController _prefs = StudentPrefsController(_api);
  Map<String, dynamic>? _student;
  bool _checking = true;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final student = await _api.session();
    if (student != null) await _prefs.loadFor(student);
    if (!mounted) return;
    setState(() {
      _student = student;
      _checking = false;
    });
  }

  Future<void> _onLoggedIn(Map<String, dynamic> student) async {
    await _prefs.loadFor(student);
    if (!mounted) return;
    setState(() => _student = student);
  }

  Future<void> _refreshStudent() async {
    final student = await _api.session();
    if (!mounted || student == null) return;
    setState(() => _student = student);
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _prefs,
      builder: (context, _) {
        final p = _prefs.prefs;
        return MaterialApp(
          title: 'رفيق المذاكرة',
          debugShowCheckedModeBanner: false,
          locale: const Locale('ar'),
          supportedLocales: const [Locale('ar'), Locale('en')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
          ],
          theme: rafiqTheme(Brightness.light, studentTheme: p.studentTheme),
          darkTheme: rafiqTheme(Brightness.dark, studentTheme: p.studentTheme),
          themeMode: p.theme == 'dark' ? ThemeMode.dark : ThemeMode.light,
          builder: (context, child) {
            final mq = MediaQuery.of(context);
            return Directionality(
              textDirection: TextDirection.rtl,
              child: MediaQuery(
                data: mq.copyWith(
                  textScaler: TextScaler.linear(p.textScale),
                ),
                child: child ?? const SizedBox.shrink(),
              ),
            );
          },
          home: _checking
              ? const _Splash()
              : _student == null
                  ? LoginScreen(api: _api, onLoggedIn: _onLoggedIn)
                  : HomeShell(
                      api: _api,
                      student: _student!,
                      prefs: _prefs,
                      onStudentChanged: _refreshStudent,
                      onLogout: () {
                        _prefs.clear();
                        setState(() => _student = null);
                      },
                    ),
        );
      },
    );
  }
}

class _Splash extends StatelessWidget {
  const _Splash();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 88,
              height: 88,
              decoration: BoxDecoration(
                gradient: RafiqTokens.brandGradient,
                borderRadius: BorderRadius.circular(RafiqTokens.rLg),
              ),
              child: const Icon(Icons.school_rounded,
                  color: Colors.white, size: 46),
            ),
            const SizedBox(height: RafiqTokens.s6),
            const Skeleton(width: 150, height: 14),
            const SizedBox(height: RafiqTokens.s2),
            const Skeleton(width: 100, height: 12),
          ],
        ),
      ),
    );
  }
}
