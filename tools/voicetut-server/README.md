# خادم VoiceTut-TTS لرفيق (Tier 0)

صوت مصري طبيعي محلي (VoiceTut-TTS) بيشتغل على جهاز فيه GPU — لابتوب أبو حازم
أو Colab — ورفيق على Contabo بيكلمه HTTP. ده **Tier 0 للنصوص العربية فقط**
قبل OpenAI، وبعده ElevenLabs ثم Gemini ثم Edge.

**القاعدة الذهبية:** لو `VOICETUT_TTS_URL` مش موجود على Contabo، كل حاجة
بتشتغل زي ما هي بالظبط (نفس الـ hash ونفس السلسلة). ولو الخادم وقع أو
التونل اتقطع، رفيق بيرجع للسلسلة العادية فوراً من غير خطأ، وبيعمل
cooldown 60 ثانية عشان ما يضيفش تأخير على كل طلب.

## الـ API

| الطلب | الوصف |
|---|---|
| `GET /health` | `{"ok": true, "gpu": true, "speakers": ["Ahmed", "Yara", ...]}` — من غير توكن، وما بيستناش الـ GPU |
| `POST /v1/tts` | Bearer token + JSON `{"text", "speaker", "speed", "format": "mp3"}` ويرجع MP3 ‏128k ‏44.1kHz (`audio/mpeg`) |

الأصوات المدمجة في النموذج: Ahmed, Ali, Hassan, Karim, Mahmoud, Mohammed,
Mostafa, Ramy, Shaker, Tareq, Yehia, Youssef, Hadeer, Hanan, Mariam, Rana,
Sarah, Yasmin, Yara. الافتراضي في رفيق: `Ahmed` للعربي/المعلم و`Yara` للطالبة.

## 1) التشغيل على اللابتوب (الوضع الحالي)

النموذج موجود في `C:\Users\Administrator\.cache\voicetut_model` وبيئة Python
في `C:\Users\Administrator\.venvs\voicetut` (فيها fastapi وuvicorn و
voicetut-tts وomnivoice جاهزين). من PowerShell:

```powershell
cd D:\my_app\rafeeq-study\tools\voicetut-server
$env:VOICETUT_MODEL_DIR = "C:\Users\Administrator\.cache\voicetut_model"
$env:VOICETUT_TTS_TOKEN = "<توكن سري طويل تختاره>"
C:\Users\Administrator\.venvs\voicetut\Scripts\python.exe server.py
```

الخادم بيحمل النموذج مرة واحدة على الـ GPU (float16) وبيسمع على
`http://127.0.0.1:8765` بس (مش مكشوف للشبكة). التحميل بياخد شوية؛
`/health` بيرجع `503` لحد ما يجهز وبعدين `200`.

تجربة سريعة من نافذة تانية:

```powershell
Invoke-RestMethod http://127.0.0.1:8765/health
$headers = @{ Authorization = "Bearer <نفس التوكن>" }
$body = @{ text = "ازيك يا بطل، عامل ايه النهاردة؟"; speaker = "Ahmed"; speed = 1.0; format = "mp3" } | ConvertTo-Json
Invoke-WebRequest -Method Post -Uri http://127.0.0.1:8765/v1/tts -Headers $headers -ContentType "application/json" -Body $body -OutFile test.mp3
```

متغيرات اختيارية: `VOICETUT_HOST` و`VOICETUT_PORT` (الافتراضي
`127.0.0.1:8765`) و`FFMPEG` لو ffmpeg مش في الـ PATH (الافتراضي بيجرب
`C:\ffmpeg\bin\ffmpeg.exe`).

> **مهم:** لو `VOICETUT_TTS_TOKEN` مش مضبوط، الخادم بيشتغل من غير حماية
> (مع تحذير في اللوج) — ده للتجربة المحلية بس. قبل أي Tunnel لازم التوكن.

## 2) التشغيل على Colab (بديل لما اللابتوب مقفول)

1. Runtime ‏← Change runtime type ‏← GPU (T4 كفاية).
2. في خلية:

```python
!pip install -q fastapi uvicorn voicetut-tts==0.1.1 omnivoice==0.2.1
!apt-get -qq install -y ffmpeg
# ارفع server.py من مجلد tools/voicetut-server أو انسخه في خلية
import os
os.environ["VOICETUT_TTS_TOKEN"] = "<نفس التوكن>"
# VOICETUT_MODEL_DIR مش لازم: النموذج هيتنزل من Hugging Face
# (mohammedaly22/VoiceTut-TTS) أول مرة
!python server.py
```

3. اكشف المنفذ 8765 بتونل (الخطوة الجاية) وخد الرابط العام.

ملحوظة: جلسة Colab بتقفل لوحدها، فده حل مؤقت/تجريبي مش دائم.

## 3) Cloudflare Tunnel (توصيل Contabo باللابتوب)

الخادم بيسمع على localhost بس، فالتونل هو اللي بيوصّل. على اللابتوب:

```powershell
# تثبيت مرة واحدة: winget install Cloudflare.cloudflared
# تجربة سريعة برابط مؤقت (بيتغير كل مرة):
cloudflared tunnel --url http://127.0.0.1:8765
```

هيطبع رابط زي `https://xxxx.trycloudflare.com` — ده اللي بيتحط في
`VOICETUT_TTS_URL` على Contabo. للرابط الثابت اعمل Named Tunnel على دومينك
(مثلاً `voicetut.claimer.cc`) من Cloudflare Zero Trust واربطه بـ
`http://127.0.0.1:8765`، وشغّل `cloudflared tunnel run <name>`.

الحماية طبقتين: التوكن (Bearer) + إن الخادم مش مكشوف إلا عبر التونل.
ما تشاركش التوكن وما تحطوش في Git.

## 4) ربط Contabo

في `.env` بتاع رفيق على Contabo (مش في الريبو):

```dotenv
VOICETUT_TTS_URL=https://voicetut.claimer.cc
VOICETUT_TTS_TOKEN=<نفس التوكن اللي على اللابتوب>
VOICETUT_VOICE_AR=Ahmed
VOICETUT_VOICE_TEACHER=Ahmed
VOICETUT_VOICE_STUDENT=Yara
```

وبعدين إعادة تشغيل التطبيق (pm2). من اللحظة دي:

- ملخصات الدروس: VoiceTut أولاً وبيتحفظ الصوت باسم `voicetut:Ahmed`،
  والـ content_hash بيتبدل لنسخة VoiceTut فالملخصات القديمة هتتجدد
  تدريجياً عند الطلب. لو الخادم واقع، بيكمل OpenAI ثم ElevenLabs ثم
  Gemini ثم Edge من غير خطأ.
- `/api/tts` للعربي (`ar-EG`) بس: VoiceTut بمهلة 8 ثواني وكاش دائم على
  القرص (`source: voicetut`). الإنجليزي ما بيتلمسش.
- الشرح الصوتي للدرس (بودكاست المعلم/الطالبة)، تعليق الشرائح، والتقرير
  الصوتي لولي الأمر: VoiceTut أولاً مع رجوع فوري عند الفشل.
- فحص صحة سريع (`GET /health` بمهلة 2.5 ثانية) قبل أول توليد، وكاش
  للنتيجة 30 ثانية، وcooldown ‏60 ثانية بعد أي فشل.

لإيقافه فوراً: شيل `VOICETUT_TTS_URL` من `.env` على Contabo واعمل restart —
بيرجع كل حاجة لما قبل VoiceTut.

## 5) توليد دفعة ملخصات مرة واحدة (batch)

لما تحب تولّد ملخصات كتير على اللابتوب مباشرة بدل ما تستنى طلبات الأطفال:

```powershell
cd D:\my_app\rafeeq-study\tools\voicetut-server
$env:VOICETUT_TTS_TOKEN = "<نفس التوكن>"
C:\Users\Administrator\.venvs\voicetut\Scripts\python.exe batch_pregenerate.py `
  --input summaries.json --out-dir D:\voicetut-audio --speaker Ahmed
```

- `summaries.json`: قائمة `[{"id": "...", "text": "..."}]` (أو
  `{"items": [...]}`؛ الـ id ممكن يبقى `folder_id`، والنص ممكن يبقى
  `speech_text`/`script`/`content`، وكل عنصر يقدر يحدد `speaker`/`speed`).
- الناتج: `<id>.mp3` لكل ملخص + `report.json` فيه النجاح/الفشل/المتخطي.
- اللي موجود واتولد قبل كده بيتخطى (`--force` لإعادة التوليد).
- **الفشل بيفضل فشل**: السكربت ما بيبدلش أي ملخص بصوت عادي (Edge/OpenAI)،
  وكود الخروج 1 لو فيه أي فشل، 2 لو الخادم مش شغال أصلاً.

## ملحوظات عن مكتبة voicetut_tts الحقيقية (0.1.1)

اتأكدنا من الحزمة المثبتة في `.venvs\voicetut` قبل الكتابة:

- `VoiceTutTTS.from_pretrained(model_path, device="cuda", dtype="float16")`
  — الـ `dtype` **نص** مش `torch.float16`، ومفيش باراميتر `use_kernels`
  (أي kwargs زيادة بتروح لـ OmniVoice/transformers اللي ما بتقبلهاش)،
  فالخادم ما بيبعتوش.
- `synthesize_long(text, wav, gap_ms=130, speaker=..., num_step=40,
  guidance_scale=2.2, speed=...)` — knobs التوليد بتعدي `**kwargs` لحد
  `GenerationParams`، والنص الطويل بيتقسم جمل جوّه المكتبة.
- الأصوات من `reference_speakers/references.json` جنب النموذج، و
  `list_speakers()` بيرجع كائنات `Speaker` فيها `speaker_name`.
- حزمة `voicetut-tts` لوحدها ما بتجيبش torch/omnivoice؛ دول مثبتين
  منفصلين في البيئة (شوف `requirements.txt`).
