// ignore: deprecated_member_use
import 'dart:html' as html;

/// فتح رابط خارجي على الويب (نفس النافذة — مناسب لبدء OAuth جوجل
/// ولصفحات الطباعة اللايف).
bool openExternalUrl(String url) {
  html.window.location.assign(url);
  return true;
}
