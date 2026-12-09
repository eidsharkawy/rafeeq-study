# النسخ الاحتياطي التلقائي اليومي — Rafeeq

آلية نسخة يومية لقاعدة البيانات **خارج مجلد التطبيق**، مع تدوير آمن ووجهة
خارجية اختيارية. لا تمسّ أي نسخ يدوية موجودة.

## بتشتغل إزاي

- `scripts/backup-db.mjs` (Node، بدون أي مكتبات خارجية):
  - لقطة متسقة من القاعدة الحية بـ `VACUUM INTO` (آمنة والتطبيق شغال، WAL محسوب).
  - فحص `PRAGMA integrity_check` على النسخة قبل اعتمادها.
  - ضغط gzip + ملف `.sha256` جنبها، صلاحيات `0600`.
  - الوجهة الافتراضية `/opt/backups/rafeeq/auto/` — مجلد فرعي مخصص للآلية دي،
    فالنسخ اليدوية في `/opt/backups/rafeeq/` برّه نطاقها تمامًا.
  - قفل منع تشغيل مزدوج (`.backup.lock`، بيعتبر قديم بعد ساعتين).
- **التدوير**: بيحذف فقط ملفات الآلية دي (`rafeeq-auto-YYYYMMDD-HHmmss.db.gz`
  وملف الـ`.sha256` بتاعها)، فقط اللي عدّى عليها `BACKUP_RETENTION_DAYS`
  (افتراضي 14 يوم)، ودايمًا بيحتفظ بأحدث `BACKUP_KEEP_MIN` نسخة (افتراضي 7)
  مهما كان عمرها. أي ملف تاني في المجلد مش بيتمس.
- **الوجهة الخارجية (اختيارية)**: لو `BACKUP_REMOTE` متظبطة، النسخة بتتنسخ
  بـ rsync (أو scp بـ `BACKUP_REMOTE_METHOD=scp`) لمكان برّه السيرفر.
  المصادقة بمفتاح SSH بس (`BACKUP_SSH_KEY` = مسار المفتاح، `BatchMode`) —
  مفيش أي أسرار في الكود. النسخ على الوجهة الخارجية **مش بتتحذف** من هنا أبدًا
  (تدويرها مسؤولية الوجهة نفسها).
- `BACKUP_INCLUDE_MEDIA=1` مع وجهة خارجية: بيزامن كمان مجلد `lesson-media`
  اللي جنب القاعدة إلى `BACKUP_REMOTE/media/` بـ rsync من غير `--delete`.

## حدود صريحة

- من غير `BACKUP_REMOTE` النسخة على **نفس السيرفر ونفس القرص** — بتحمي من
  حذف/فساد القاعدة، مش من ضياع السيرفر نفسه. الخارجي الحقيقي محتاج وجهة
  (سيرفر تاني / تخزين متوافق مع rsync-ssh) ومفتاح SSH مظبوط عليها.
- النسخة الافتراضية **قاعدة بيانات بس**: ملفات الكتب PDF وصوت/فيديو الدروس
  اللي على القرص (`data/lesson-media` وغيرها) مش جواها إلا بتفعيل
  `BACKUP_INCLUDE_MEDIA=1` مع وجهة خارجية.
- مفيش تشفير للنسخة نفسها (gzip بس) — حمايتها بصلاحيات الملفات وأمان الوجهة.
  لو الوجهة مش موثوقة تمامًا، لازم تشفير قبل الرفع (مش موجود حاليًا).

## التثبيت على السيرفر (وقت النشر)

```bash
# 1) بعد نشر الكود في /var/www/study-app:
sudo APP_DIR=/var/www/study-app bash /var/www/study-app/scripts/install-backup-cron.sh
#    بينشئ /etc/cron.d/rafeeq-backup (يوميًا 03:30 بتوقيت السيرفر)
#    وقالب /etc/rafeeq-backup.env لو مش موجود. إعادة التشغيل آمنة (idempotent).

# 2) عدّل الإعدادات لو محتاج (خصوصًا تفعيل الوجهة الخارجية):
sudo nano /etc/rafeeq-backup.env

# 3) جرّب فورًا قبل ما تستنى الكرون:
set -a; . /etc/rafeeq-backup.env; set +a
node /var/www/study-app/scripts/backup-db.mjs --dry-run   # عرض الخطة بس
node /var/www/study-app/scripts/backup-db.mjs             # نسخة حقيقية
ls -lh /opt/backups/rafeeq/auto/
```

تفعيل الوجهة الخارجية (مرة واحدة): اعمل مفتاح SSH مخصص على السيرفر
(`ssh-keygen -t ed25519 -f /root/.ssh/rafeeq-backup`)، حط المفتاح العام على
الوجهة، وفعّل `BACKUP_REMOTE` و`BACKUP_SSH_KEY` في `/etc/rafeeq-backup.env`.
يُفضّل `BACKUP_REMOTE_REQUIRED=1` عشان فشل النسخ الخارجي يبان كخطأ في اللوج
بدل ما يعدي في صمت (النسخة المحلية بتفضل سليمة في الحالتين).

متغيرات البيئة: `DATABASE_PATH`، `BACKUP_DIR`، `BACKUP_RETENTION_DAYS`،
`BACKUP_KEEP_MIN`، `BACKUP_REMOTE`، `BACKUP_REMOTE_METHOD` (`rsync`|`scp`)،
`BACKUP_SSH_KEY`، `BACKUP_REMOTE_REQUIRED`، `BACKUP_INCLUDE_MEDIA`.

## الاسترجاع

```bash
# تحقق من سلامة النسخة الأول:
cd /opt/backups/rafeeq/auto && sha256sum -c rafeeq-auto-YYYYMMDD-HHmmss.db.gz.sha256
gunzip -k rafeeq-auto-YYYYMMDD-HHmmss.db.gz        # يطلع ملف .db
# أوقف التطبيق، استبدل القاعدة (احتفظ بالحالية جانبًا)، وشغّل:
pm2 stop study-app
mv /var/www/study-app/data/rafeeq.db /var/www/study-app/data/rafeeq.db.before-restore
cp rafeeq-auto-YYYYMMDD-HHmmss.db /var/www/study-app/data/rafeeq.db
rm -f /var/www/study-app/data/rafeeq.db-wal /var/www/study-app/data/rafeeq.db-shm
pm2 start study-app
curl -s http://127.0.0.1:3020/api/health
```
