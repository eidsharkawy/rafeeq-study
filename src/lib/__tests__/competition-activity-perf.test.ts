import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-competition-perf-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { competitionActivityFor, competitionActivityForMany } from "../competition-activity";
import { buildCompetitionFixture } from "./competition-snapshot-fixture";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

const sorted = (rows: ReturnType<typeof competitionActivityFor>) =>
  [...rows].sort((a, b) => a.day.localeCompare(b.day));

describe("competition activity batching (perf, same numbers)", () => {
  it("ForMany matches For 1:1 per child, and query count collapses", () => {
    buildCompetitionFixture(getDb());
    const db = getDb() as unknown as { prepare: (...a: unknown[]) => unknown };
    // Warm up (schema/backfill) so only the measured reads are counted.
    competitionActivityFor("snap-a", "2026-12-12", "2026-12-17");

    const batch = competitionActivityForMany(["snap-a", "snap-b", "snap-empty"], "2026-12-12", "2026-12-17");
    for (const id of ["snap-a", "snap-b", "snap-empty"]) {
      expect(sorted(batch.get(id) ?? [])).toEqual(sorted(competitionActivityFor(id, "2026-12-12", "2026-12-17")));
    }
    expect(batch.get("snap-empty")).toEqual([]);

    const orig = db.prepare.bind(db);
    let prepares = 0;
    db.prepare = (...a: unknown[]) => {
      prepares++;
      return orig(...a);
    };
    try {
      prepares = 0;
      competitionActivityFor("snap-a", "2026-12-12", "2026-12-17");
      const single = prepares;
      // Old implementation: 12 prepares per call (7 data + 5 table-exists).
      expect(single).toBe(3);

      // Sibling-competition workload: 2 children x 5 contiguous weeks.
      prepares = 0;
      const t0 = performance.now();
      const wide = competitionActivityForMany(["snap-a", "snap-b"], "2026-11-14", "2026-12-17");
      const batchMs = performance.now() - t0;
      const batchPrepares = prepares;
      expect(batchPrepares).toBe(3);
      expect(sorted(wide.get("snap-a") ?? []).filter((b) => b.day >= "2026-12-12")).toEqual(
        sorted(competitionActivityFor("snap-a", "2026-12-12", "2026-12-17"))
      );
      console.log(
        `PERF single-call prepares=${single} (was 12); 2 kids x 5 weeks batched prepares=${batchPrepares} (was 10 calls x 12 = 120) in ${batchMs.toFixed(2)}ms`
      );
    } finally {
      db.prepare = orig;
    }
  });

  it("xp_events kind/ref index exists and connection runs WAL + synchronous=NORMAL", () => {
    const db = getDb();
    const idx = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'xp_events'").all() as Array<{ name: string }>;
    expect(idx.map((r) => r.name)).toContain("idx_xp_child_kind_ref_day");
    const sync = db.prepare("PRAGMA synchronous").get() as { synchronous: number };
    expect(Number(sync.synchronous)).toBe(1); // 1 = NORMAL
    const jm = db.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    expect(String(jm.journal_mode).toLowerCase()).toBe("wal");
  });
});
