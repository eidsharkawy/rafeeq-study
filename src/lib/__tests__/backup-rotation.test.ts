import { describe, expect, it } from "vitest";
// The backup script is plain .mjs (runs on the server with bare node);
// its pure rotation helpers are exported for this test.
// @ts-ignore no type declarations for the .mjs script
import { backupFileName, parseBackupName, selectExpiredBackups } from "../../../scripts/backup-db.mjs";

const name = (daysAgo: number, now: Date) => backupFileName(new Date(now.getTime() - daysAgo * 24 * 3600 * 1000));

describe("backup rotation", () => {
  const now = new Date(2026, 11, 9, 3, 30, 0);

  it("names and parses its own files round-trip", () => {
    const n = backupFileName(now);
    expect(n).toBe("rafeeq-auto-20261209-033000.db.gz");
    expect(parseBackupName(n)?.getTime()).toBe(now.getTime());
  });

  it("never touches foreign/manual files", () => {
    const foreign = [
      "rafeeq-backup-2026-01-01.db",
      "manual-copy.db.gz",
      "rafeeq-auto-20260101-033000.db", // not gzipped: not ours
      "rafeeq-auto-20260101-033000.db.gz.sha256",
      ".backup.lock",
      "notes.txt",
    ];
    expect(parseBackupName(foreign[0])).toBeNull();
    expect(selectExpiredBackups(foreign, { now, retentionDays: 14, keepMin: 1 })).toEqual([]);
  });

  it("deletes only own backups past retention, beyond keepMin", () => {
    const names = [0, 1, 5, 13, 15, 20, 40].map((d) => name(d, now));
    const expired = selectExpiredBackups(names, { now, retentionDays: 14, keepMin: 3 });
    expect(expired.sort()).toEqual([name(15, now), name(20, now), name(40, now)].sort());
  });

  it("always keeps the newest keepMin, however old", () => {
    const names = [30, 60, 90].map((d) => name(d, now));
    expect(selectExpiredBackups(names, { now, retentionDays: 14, keepMin: 7 })).toEqual([]);
    expect(selectExpiredBackups(names, { now, retentionDays: 14, keepMin: 2 })).toEqual([name(90, now)]);
  });

  it("keeps everything inside the retention window", () => {
    const names = Array.from({ length: 14 }, (_, i) => name(i, now));
    expect(selectExpiredBackups(names, { now, retentionDays: 14, keepMin: 7 })).toEqual([]);
  });
});
