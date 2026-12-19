import 'package:flutter/material.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets.dart';
import 'parent.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.api, required this.onLoggedIn});

  final Api api;
  final void Function(Map<String, dynamic> student) onLoggedIn;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _username = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _obscure = true;
  String? _error;

  Future<void> _submit() async {
    final u = _username.text.trim();
    final p = _password.text;
    if (u.isEmpty || p.isEmpty) {
      setState(() => _error = 'أدخل اسم المستخدم وكلمة المرور');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await widget.api.login(u, p);
      if (!mounted) return;
      if (res.student != null) {
        widget.onLoggedIn(res.student!);
      } else {
        setState(() {
          _busy = false;
          _error = res.error ?? 'اسم المستخدم أو كلمة المرور غير صحيحة';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'تعذر الاتصال بالسيرفر، حاول مرة أخرى';
      });
    }
  }

  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    return Scaffold(
      body: Stack(
        children: [
          // خلفية بتدرجات ناعمة من هوية رفيق
          Positioned(
            top: -120,
            right: -80,
            child: _blob(RafiqTokens.terracotta.withOpacity(dark ? 0.22 : 0.16), 300),
          ),
          Positioned(
            bottom: -140,
            left: -90,
            child: _blob(RafiqTokens.teal.withOpacity(dark ? 0.20 : 0.14), 320),
          ),
          Positioned(
            top: 190,
            left: -60,
            child: _blob(RafiqTokens.marigold.withOpacity(dark ? 0.16 : 0.18), 170),
          ),
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(RafiqTokens.s6),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 430),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      GestureDetector(
                        onLongPress: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => ParentGateScreen(api: widget.api),
                          ),
                        ),
                        child: Container(
                        width: 96,
                        height: 96,
                        decoration: BoxDecoration(
                          gradient: RafiqTokens.brandGradient,
                          borderRadius: BorderRadius.circular(RafiqTokens.rLg),
                          boxShadow: RafiqTokens.softShadow(
                            RafiqTokens.terracotta,
                            opacity: 0.4,
                          ),
                        ),
                        child: const Icon(
                          Icons.school_rounded,
                          color: Colors.white,
                          size: 50,
                        ),
                        ),
                      ),
                      const SizedBox(height: RafiqTokens.s5),
                      Text('رفيق المذاكرة', style: theme.textTheme.displaySmall),
                      const SizedBox(height: RafiqTokens.s1),
                      Text(
                        'رفيقك اليومي للمذاكرة والمراجعة',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onSurface.withOpacity(0.65),
                        ),
                      ),
                      const SizedBox(height: RafiqTokens.s8),
                      Container(
                        padding: const EdgeInsets.all(RafiqTokens.s6),
                        decoration: BoxDecoration(
                          color: dark
                              ? RafiqTokens.surfaceDark
                              : RafiqTokens.surfaceLight,
                          borderRadius: BorderRadius.circular(RafiqTokens.rLg),
                          boxShadow: RafiqTokens.cardShadow(dark),
                        border: RafiqTokens.inkBorder(dark),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text('تسجيل دخول الطالب',
                                style: theme.textTheme.titleLarge),
                            const SizedBox(height: RafiqTokens.s5),
                            TextField(
                              controller: _username,
                              textInputAction: TextInputAction.next,
                              autofillHints: const [AutofillHints.username],
                              decoration: const InputDecoration(
                                labelText: 'اسم المستخدم',
                                prefixIcon: Icon(Icons.person_rounded),
                              ),
                            ),
                            const SizedBox(height: RafiqTokens.s4),
                            TextField(
                              controller: _password,
                              obscureText: _obscure,
                              textInputAction: TextInputAction.done,
                              onSubmitted: (_) => _busy ? null : _submit(),
                              decoration: InputDecoration(
                                labelText: 'كلمة المرور',
                                prefixIcon: const Icon(Icons.lock_rounded),
                                suffixIcon: IconButton(
                                  icon: Icon(_obscure
                                      ? Icons.visibility_rounded
                                      : Icons.visibility_off_rounded),
                                  onPressed: () =>
                                      setState(() => _obscure = !_obscure),
                                ),
                              ),
                            ),
                            AnimatedSize(
                              duration: const Duration(milliseconds: 220),
                              child: _error == null
                                  ? const SizedBox.shrink()
                                  : Padding(
                                      padding: const EdgeInsets.only(
                                          top: RafiqTokens.s4),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: RafiqTokens.s3,
                                          vertical: RafiqTokens.s2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: RafiqTokens.danger
                                              .withOpacity(0.1),
                                          borderRadius: BorderRadius.circular(
                                              RafiqTokens.rSm),
                                        ),
                                        child: Row(
                                          children: [
                                            const Icon(
                                              Icons.error_outline_rounded,
                                              color: RafiqTokens.danger,
                                              size: 19,
                                            ),
                                            const SizedBox(
                                                width: RafiqTokens.s2),
                                            Expanded(
                                              child: Text(
                                                _error!,
                                                style: const TextStyle(
                                                  color: RafiqTokens.danger,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                            ),
                            const SizedBox(height: RafiqTokens.s6),
                            GradientButton(
                              label: 'دخول',
                              icon: Icons.login_rounded,
                              busy: _busy,
                              onPressed: _busy ? null : _submit,
                            ),
                            const SizedBox(height: RafiqTokens.s3),
                            TextButton.icon(
                              icon: const Icon(Icons.family_restroom_rounded),
                              label: const Text('دخول ولي الأمر'),
                              onPressed: () => Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (_) =>
                                      ParentGateScreen(api: widget.api),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _blob(Color color, double size) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: color, shape: BoxShape.circle),
      );
}
