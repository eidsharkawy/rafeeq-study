import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq_flutter/api.dart';

void main() {
  test('ttsUrl routes Arabic text to the Arabic Phonon accent', () {
    final url = Api().ttsUrl('ما هي عاصمة مصر؟');
    expect(url, contains('/api/tts'));
    expect(url, contains('accent=ar-EG'));
  });

  test('ttsUrl routes English text to en-US', () {
    final url = Api().ttsUrl('What is the capital of Egypt?');
    expect(url, contains('accent=en-US'));
  });
}
