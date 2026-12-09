#!/usr/bin/env bash
# Install the daily Rafeeq DB backup cron job on the server. Idempotent:
# re-running replaces only this job's own cron file / crontab block.
#
#   sudo APP_DIR=/var/www/study-app bash scripts/install-backup-cron.sh [--dry-run]
#
# Settings live in an env file (default /etc/rafeeq-backup.env, mode 600) that
# YOU create — see scripts/BACKUP.md. This installer never writes secrets;
# if the env file is missing it creates a commented template with safe defaults.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/study-app}"
NODE_BIN="${NODE_BIN:-$(command -v node || echo /usr/bin/node)}"
ENV_FILE="${BACKUP_ENV_FILE:-/etc/rafeeq-backup.env}"
LOG_FILE="${BACKUP_LOG_FILE:-/var/log/rafeeq-backup.log}"
CRON_TIME="${BACKUP_CRON_TIME:-30 3}"   # minute hour, server local time
DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

SCRIPT="$APP_DIR/scripts/backup-db.mjs"
CMD="set -a; [ -f $ENV_FILE ] && . $ENV_FILE; set +a; $NODE_BIN $SCRIPT >> $LOG_FILE 2>&1"

if [ "$DRY_RUN" = "1" ]; then
  echo "dry-run: cron line would be:"
  echo "$CRON_TIME * * * root $CMD"
  echo "dry-run: env file: $ENV_FILE (template created only if missing)"
  exit 0
fi

[ -f "$SCRIPT" ] || { echo "ERROR: $SCRIPT not found — deploy the app first or set APP_DIR" >&2; exit 1; }
[ -x "$NODE_BIN" ] || { echo "ERROR: node not found at $NODE_BIN — set NODE_BIN" >&2; exit 1; }

if [ ! -f "$ENV_FILE" ]; then
  cat > "$ENV_FILE" <<'EOF'
# Rafeeq automatic backup settings (see scripts/BACKUP.md). No secrets here:
# remote auth is by SSH key file only.
DATABASE_PATH=/var/www/study-app/data/rafeeq.db
BACKUP_DIR=/opt/backups/rafeeq/auto
BACKUP_RETENTION_DAYS=14
BACKUP_KEEP_MIN=7
# Uncomment for the off-server copy (needs key-based SSH to that host):
#BACKUP_REMOTE=user@backup-host:/srv/rafeeq-backups/
#BACKUP_SSH_KEY=/root/.ssh/rafeeq-backup
#BACKUP_REMOTE_REQUIRED=1
#BACKUP_INCLUDE_MEDIA=1
EOF
  chmod 600 "$ENV_FILE"
  echo "created env template: $ENV_FILE (edit it to enable the off-server copy)"
fi

mkdir -p /opt/backups/rafeeq/auto
chmod 700 /opt/backups/rafeeq/auto || true
touch "$LOG_FILE" || true

if [ -w /etc/cron.d ] || [ "$(id -u)" = "0" ]; then
  cat > /etc/cron.d/rafeeq-backup <<EOF
# Rafeeq daily DB backup — managed by scripts/install-backup-cron.sh, do not edit by hand.
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
$CRON_TIME * * * root $CMD
EOF
  chmod 644 /etc/cron.d/rafeeq-backup
  echo "installed /etc/cron.d/rafeeq-backup (daily at $CRON_TIME server time)"
else
  # Non-root fallback: a marked block in the user's own crontab.
  TMP="$(mktemp)"
  crontab -l 2>/dev/null | sed '/# >>> rafeeq-backup >>>/,/# <<< rafeeq-backup <<</d' > "$TMP" || true
  {
    echo "# >>> rafeeq-backup >>>"
    echo "$CRON_TIME * * * $CMD"
    echo "# <<< rafeeq-backup <<<"
  } >> "$TMP"
  crontab "$TMP"
  rm -f "$TMP"
  echo "installed user crontab block (daily at $CRON_TIME server time)"
fi

echo "verify now with:  set -a; . $ENV_FILE; set +a; $NODE_BIN $SCRIPT --dry-run"
echo "first real run:   set -a; . $ENV_FILE; set +a; $NODE_BIN $SCRIPT && ls -lh /opt/backups/rafeeq/auto"
