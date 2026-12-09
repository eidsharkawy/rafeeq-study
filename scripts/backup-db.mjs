#!/usr/bin/env node
/**
 * Daily automatic backup of the Rafeeq SQLite database.
 *
 * - Consistent snapshot via `VACUUM INTO` (safe while the app is running, WAL included),
 *   integrity-checked, gzipped, with a .sha256 sidecar. Files are mode 0600.
 * - Destination: BACKUP_DIR (default /opt/backups/rafeeq/auto) — a dedicated subfolder,
 *   OUTSIDE the app directory, so manual backups in /opt/backups/rafeeq are never touched.
 * - Rotation deletes ONLY this mechanism's own files (rafeeq-auto-YYYYMMDD-HHmmss.db.gz
 *   and its .sha256), only past BACKUP_RETENTION_DAYS, and always keeps the newest
 *   BACKUP_KEEP_MIN copies regardless of age.
 * - Optional off-server copy: BACKUP_REMOTE=user@host:/path/ (rsync by default, or
 *   BACKUP_REMOTE_METHOD=scp). Auth is by SSH key only (BACKUP_SSH_KEY=path, BatchMode);
 *   no secrets live in this script or the repo. Remote files are never deleted here.
 * - BACKUP_INCLUDE_MEDIA=1 also rsyncs the lesson-media folder next to the DB to
 *   BACKUP_REMOTE/media/ (no --delete). Without it, only the database is backed up:
 *   book PDFs / lesson audio-video files on disk are NOT in the backup.
 *
 * Env: DATABASE_PATH, BACKUP_DIR, BACKUP_RETENTION_DAYS (14), BACKUP_KEEP_MIN (7),
 *      BACKUP_REMOTE, BACKUP_REMOTE_METHOD (rsync|scp), BACKUP_SSH_KEY,
 *      BACKUP_REMOTE_REQUIRED (1 = exit non-zero if the remote copy fails),
 *      BACKUP_INCLUDE_MEDIA (0|1)
 * Usage: node scripts/backup-db.mjs [--dry-run]
 */
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

export const BACKUP_NAME_RE = /^rafeeq-auto-(\d{8})-(\d{6})\.db\.gz$/;

export function backupFileName(date) {
  const p = (n) => String(n).padStart(2, "0");
  return (
    `rafeeq-auto-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}` +
    `-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}.db.gz`
  );
}

/** Parse the timestamp embedded in a backup file name; null for anything else. */
export function parseBackupName(name) {
  const m = BACKUP_NAME_RE.exec(name);
  if (!m) return null;
  const d = m[1];
  const t = m[2];
  const date = new Date(
    Number(d.slice(0, 4)),
    Number(d.slice(4, 6)) - 1,
    Number(d.slice(6, 8)),
    Number(t.slice(0, 2)),
    Number(t.slice(2, 4)),
    Number(t.slice(4, 6))
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Which of `names` rotation may delete: only this mechanism's own backups,
 * only older than retentionDays, and never among the newest keepMin.
 * Foreign files (manual backups, anything else) are never returned.
 */
export function selectExpiredBackups(names, { now = new Date(), retentionDays = 14, keepMin = 7 } = {}) {
  const mine = names
    .map((name) => ({ name, at: parseBackupName(name) }))
    .filter((x) => x.at !== null)
    .sort((a, b) => b.at - a.at || b.name.localeCompare(a.name));
  const cutoff = now.getTime() - retentionDays * 24 * 3600 * 1000;
  return mine.filter((x, i) => i >= keepMin && x.at.getTime() < cutoff).map((x) => x.name);
}

function log(msg) {
  console.log(`[rafeeq-backup ${new Date().toISOString()}] ${msg}`);
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });
}

function runRemoteCopy({ files, mediaDir, env }) {
  const remote = env.BACKUP_REMOTE;
  const method = (env.BACKUP_REMOTE_METHOD || "rsync").toLowerCase();
  const sshArgs = ["-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=30"];
  if (env.BACKUP_SSH_KEY) sshArgs.push("-i", env.BACKUP_SSH_KEY);
  const sshCmd = ["ssh", ...sshArgs].join(" ");

  const jobs = [];
  if (method === "scp") {
    jobs.push({ cmd: "scp", args: [...sshArgs, ...files, remote] });
  } else {
    jobs.push({ cmd: "rsync", args: ["-az", "-e", sshCmd, ...files, remote] });
    if (env.BACKUP_INCLUDE_MEDIA === "1" && mediaDir && fs.existsSync(mediaDir)) {
      const mediaRemote = remote.replace(/\/?$/, "/media/");
      jobs.push({ cmd: "rsync", args: ["-az", "-e", sshCmd, `${mediaDir}/`, mediaRemote] });
    }
  }
  for (const job of jobs) {
    log(`remote copy via ${job.cmd} -> ${remote}`);
    const res = spawnSync(job.cmd, job.args, { stdio: "inherit" });
    if (res.error || res.status !== 0) {
      throw new Error(`${job.cmd} failed (${res.error ? res.error.message : `exit ${res.status}`})`);
    }
  }
}

export async function runBackup(env = process.env, { dryRun = false, now = new Date() } = {}) {
  const dbPath = env.DATABASE_PATH || "/var/www/study-app/data/rafeeq.db";
  const backupDir = env.BACKUP_DIR || "/opt/backups/rafeeq/auto";
  const retentionDays = Math.max(1, Number(env.BACKUP_RETENTION_DAYS) || 14);
  const keepMin = Math.max(1, Number(env.BACKUP_KEEP_MIN) || 7);
  const fileName = backupFileName(now);
  const destGz = path.join(backupDir, fileName);

  if (dryRun) {
    log(`dry-run: would snapshot ${dbPath} -> ${destGz} (retention ${retentionDays}d, keep >= ${keepMin})`);
    log(env.BACKUP_REMOTE ? `dry-run: would copy to ${env.BACKUP_REMOTE}` : "dry-run: no BACKUP_REMOTE set (local only)");
    return { destGz, dryRun: true };
  }

  if (!fs.existsSync(dbPath)) throw new Error(`database not found: ${dbPath} (set DATABASE_PATH)`);
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });

  // Single-instance lock; a lock older than 2h is considered stale (crashed run).
  const lockPath = path.join(backupDir, ".backup.lock");
  try {
    const st = fs.statSync(lockPath);
    if (Date.now() - st.mtimeMs < 2 * 3600 * 1000) {
      log("another backup run holds the lock; skipping");
      return { skipped: true };
    }
    fs.unlinkSync(lockPath);
  } catch {
    /* no lock */
  }
  fs.writeFileSync(lockPath, String(process.pid), { flag: "wx" });

  const tmpDb = path.join(backupDir, `.tmp-${process.pid}.db`);
  const tmpGz = `${destGz}.part`;
  try {
    // Consistent snapshot of the live (WAL) database without stopping the app.
    const src = new DatabaseSync(dbPath, { readOnly: true });
    try {
      src.exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`);
    } finally {
      src.close();
    }
    const check = new DatabaseSync(tmpDb, { readOnly: true });
    try {
      const row = check.prepare("PRAGMA integrity_check").get();
      const verdict = row ? Object.values(row)[0] : "";
      if (verdict !== "ok") throw new Error(`integrity_check failed: ${verdict}`);
    } finally {
      check.close();
    }

    await pipeline(fs.createReadStream(tmpDb), createGzip({ level: 9 }), fs.createWriteStream(tmpGz, { mode: 0o600 }));
    fs.renameSync(tmpGz, destGz);
    fs.chmodSync(destGz, 0o600);
    const digest = await sha256File(destGz);
    fs.writeFileSync(`${destGz}.sha256`, `${digest}  ${fileName}\n`, { mode: 0o600 });
    const sizeMb = (fs.statSync(destGz).size / 1024 / 1024).toFixed(2);
    log(`backup written: ${destGz} (${sizeMb} MB, sha256 ${digest.slice(0, 12)}…)`);

    // Rotation: only this mechanism's files, past retention, beyond keepMin.
    const expired = selectExpiredBackups(fs.readdirSync(backupDir), { now, retentionDays, keepMin });
    for (const name of expired) {
      fs.unlinkSync(path.join(backupDir, name));
      try {
        fs.unlinkSync(path.join(backupDir, `${name}.sha256`));
      } catch {
        /* sidecar already gone */
      }
      log(`rotation: deleted expired ${name}`);
    }

    let remoteOk = null;
    if (env.BACKUP_REMOTE) {
      try {
        runRemoteCopy({
          files: [destGz, `${destGz}.sha256`],
          mediaDir: path.join(path.dirname(dbPath), "lesson-media"),
          env,
        });
        remoteOk = true;
        log("remote copy done");
      } catch (err) {
        remoteOk = false;
        log(`WARNING: remote copy failed: ${err.message} (local backup is intact)`);
        if (env.BACKUP_REMOTE_REQUIRED === "1") throw err;
      }
    } else {
      log("no BACKUP_REMOTE set: backup stays on this server only");
    }
    return { destGz, expired, remoteOk };
  } finally {
    for (const f of [tmpDb, `${tmpDb}-wal`, `${tmpDb}-shm`, tmpGz]) {
      try {
        fs.unlinkSync(f);
      } catch {
        /* already gone */
      }
    }
    try {
      fs.unlinkSync(lockPath);
    } catch {
      /* already gone */
    }
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  runBackup(process.env, { dryRun: process.argv.includes("--dry-run") }).catch((err) => {
    console.error(`[rafeeq-backup] FAILED: ${err.message}`);
    process.exit(1);
  });
}
