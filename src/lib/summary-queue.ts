import { scheduleVerification } from "./content-verify";
import { getDb, getLessonSummary, getParentById, saveLessonSummary } from "./db";
import { enqueueFactCheck } from "./fact-check";
import { GeminiQuotaError, generateLessonSummary } from "./gemini";
import { gradeLibraryId } from "./grades";
import { buildFolderSummaryContext, summaryKindForFolder } from "./lesson-summary";
import {
  isUnitEligibleForSummary,
  minContextChars,
  resolveSummaryKind,
  SUMMARY_KIND_LABELS,
  type SummaryKind,
} from "./lesson-summary-core";
import { reserveAiCall } from "./quotas";
import { queueSummaryAudio } from "./summary-audio";
import type { Folder } from "./types";

export interface EligibleSummaryLesson {
  id: string;
  name: string;
  kind: SummaryKind;
  subjectName: string;
  hasSummary: boolean;
  hasEnoughContext: boolean;
}

export interface SubjectSummaryCoverage {
  kind: SummaryKind;
  label: string;
  total: number;
  ready: number;
  missingEligible: number;
  pending: number;
}

export interface BulkSummaryStatus {
  total: number;
  ready: number;
  missingEligible: number;
  pending: number;
  running: boolean;
  doneInRun: number;
  failedInRun: number;
  lastError: string | null;
  bySubject: SubjectSummaryCoverage[];
}

interface SummaryQueueJob {
  folderId: string;
  generatedBy: string;
  parentId: string;
}

interface SummaryQueueState {
  queue: SummaryQueueJob[];
  queuedIds: Set<string>;
  runningId: string | null;
  doneInRun: number;
  failedInRun: number;
  lastError: string | null;
}

declare global {
  var __rafeeqSummaryQueue: SummaryQueueState | undefined;
}

function getQueueState(): SummaryQueueState {
  if (!globalThis.__rafeeqSummaryQueue) {
    globalThis.__rafeeqSummaryQueue = {
      queue: [],
      queuedIds: new Set<string>(),
      runningId: null,
      doneInRun: 0,
      failedInRun: 0,
      lastError: null,
    };
  }
  return globalThis.__rafeeqSummaryQueue;
}

const KIND_ORDER: SummaryKind[] = [
  "math",
  "english",
  "arabic",
  "religion",
  "science",
  "social",
  "other",
];

function collectDirectCounts(folderIds: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  if (folderIds.length === 0) return counts;

  const db = getDb();
  const tables: Array<{ table: string; extraWhere?: string }> = [
    { table: "study_cards" },
    { table: "questions" },
    { table: "vocab_words" },
    { table: "lesson_sources", extraWhere: "TRIM(COALESCE(summary_text, '')) != ''" },
  ];

  const chunkSize = 400;
  for (let i = 0; i < folderIds.length; i += chunkSize) {
    const slice = folderIds.slice(i, i + chunkSize);
    const placeholders = slice.map(() => "?").join(",");
    for (const t of tables) {
      const sql = `SELECT folder_id, COUNT(*) AS n FROM ${t.table} WHERE folder_id IN (${placeholders})${
        t.extraWhere ? ` AND ${t.extraWhere}` : ""
      } GROUP BY folder_id`;
      const rows = db.prepare(sql).all(...slice) as Array<{ folder_id: string; n: number }>;
      for (const r of rows) {
        counts.set(r.folder_id, (counts.get(r.folder_id) || 0) + r.n);
      }
    }
  }
  return counts;
}

function collectExistingSummaryIds(folderIds: string[]): Set<string> {
  const ready = new Set<string>();
  if (folderIds.length === 0) return ready;
  const db = getDb();
  const chunkSize = 400;
  for (let i = 0; i < folderIds.length; i += chunkSize) {
    const slice = folderIds.slice(i, i + chunkSize);
    const placeholders = slice.map(() => "?").join(",");
    const rows = db
      .prepare(`SELECT folder_id FROM lesson_summaries WHERE folder_id IN (${placeholders})`)
      .all(...slice) as Array<{ folder_id: string }>;
    for (const r of rows) ready.add(r.folder_id);
  }
  return ready;
}

export function listEligibleSummaryLessons(opts: {
  rootFolderId?: string;
  childId?: string;
}): EligibleSummaryLesson[] {
  const db = getDb();
  let allFolders: Folder[] = [];
  let scopedFolders: Folder[] = [];

  if (opts.rootFolderId) {
    const root = db
      .prepare("SELECT * FROM folders WHERE id = ?")
      .get(opts.rootFolderId) as unknown as Folder | undefined;
    if (!root || !root.child_id) return [];

    allFolders = db
      .prepare("SELECT * FROM folders WHERE child_id = ? ORDER BY sort_order, name")
      .all(root.child_id) as unknown as Folder[];

    const childrenMap = new Map<string, Folder[]>();
    for (const f of allFolders) {
      if (!f.parent_id) continue;
      const list = childrenMap.get(f.parent_id) || [];
      list.push(f);
      childrenMap.set(f.parent_id, list);
    }

    const visited = new Set<string>([root.id]);
    const stack: Folder[] = [root];
    const subtree: Folder[] = [];
    while (stack.length > 0) {
      const cur = stack.shift()!;
      subtree.push(cur);
      const kids = childrenMap.get(cur.id) || [];
      for (const kid of kids) {
        if (!visited.has(kid.id)) {
          visited.add(kid.id);
          stack.push(kid);
        }
      }
    }
    scopedFolders = subtree;
  } else if (opts.childId) {
    const childRow = db
      .prepare("SELECT grade_level FROM children WHERE id = ?")
      .get(opts.childId) as { grade_level: string } | undefined;
    const owners = childRow
      ? Array.from(new Set([opts.childId, gradeLibraryId(childRow.grade_level)]))
      : [opts.childId];
    const placeholders = owners.map(() => "?").join(",");
    allFolders = db
      .prepare(`SELECT * FROM folders WHERE child_id IN (${placeholders}) ORDER BY sort_order, name`)
      .all(...owners) as unknown as Folder[];
    scopedFolders = allFolders;
  } else {
    return [];
  }

  const byId = new Map<string, Folder>(allFolders.map((f) => [f.id, f]));
  const hasChildrenSet = new Set<string>();
  for (const f of allFolders) {
    if (f.parent_id) hasChildrenSet.add(f.parent_id);
  }

  const unitIds = scopedFolders.filter((f) => f.kind === "unit").map((f) => f.id);
  const directCounts = collectDirectCounts(unitIds);
  const existingSummaries = collectExistingSummaryIds(unitIds);

  const subjectFolderName = (f: Folder): string => {
    let cur: Folder | undefined = f;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.kind === "subject") return cur.name;
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return f.name;
  };

  const out: EligibleSummaryLesson[] = [];
  for (const f of scopedFolders) {
    const directItems = directCounts.get(f.id) || 0;
    const hasChildren = hasChildrenSet.has(f.id);
    if (
      !isUnitEligibleForSummary({
        kind: f.kind,
        subject_type: f.subject_type,
        hasChildren,
        directItems,
      })
    ) {
      continue;
    }

    const subjName = subjectFolderName(f);
    const kind = resolveSummaryKind(f.subject_type, subjName);
    const hasSummary = existingSummaries.has(f.id);
    const hasEnoughContext = hasSummary
      ? true
      : directItems > 0 && buildFolderSummaryContext(f.id).chars >= minContextChars(kind);

    out.push({
      id: f.id,
      name: f.name,
      kind,
      subjectName: subjName || SUMMARY_KIND_LABELS[kind].subject,
      hasSummary,
      hasEnoughContext,
    });
  }

  return out;
}

export function isSummaryPending(folderId: string): boolean {
  const s = getQueueState();
  return s.runningId === folderId || s.queuedIds.has(folderId);
}

let draining = false;

async function drain() {
  if (draining) return;
  draining = true;
  const s = getQueueState();
  const db = getDb();

  try {
    while (s.queue.length > 0) {
      const job = s.queue.shift()!;
      s.queuedIds.delete(job.folderId);
      s.runningId = job.folderId;

      try {
        const folder = db
          .prepare("SELECT * FROM folders WHERE id = ?")
          .get(job.folderId) as unknown as Folder | undefined;
        const parent = getParentById(job.parentId);
        if (!folder || !parent) {
          continue;
        }

        if (getLessonSummary(job.folderId)) {
          s.doneInRun += 1;
          continue;
        }

        const kind = summaryKindForFolder(folder);
        const { contextText, chars } = buildFolderSummaryContext(job.folderId);
        if (chars < minContextChars(kind)) {
          continue;
        }

        const quotaErr = reserveAiCall(parent);
        if (quotaErr) {
          s.lastError = quotaErr;
          s.failedInRun += 1;
          // Stop draining remaining jobs for this parent once daily/quota limit hits
          s.queue = s.queue.filter((j) => j.parentId !== job.parentId);
          s.queuedIds = new Set(s.queue.map((j) => j.folderId));
          continue;
        }

        const { content, model } = await generateLessonSummary({
          title: folder.name,
          gradeLevel: folder.grade_level,
          contextText,
          kind,
        });

        saveLessonSummary({
          folderId: job.folderId,
          content,
          model,
          sourceChars: chars,
          generatedBy: job.generatedBy,
        });
        enqueueFactCheck("lesson_summaries", [job.folderId]);
        scheduleVerification();
        try {
          queueSummaryAudio(job.folderId);
        } catch {
          /* audio generation is optional */
        }

        s.doneInRun += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        s.lastError = msg.slice(0, 240);
        s.failedInRun += 1;

        if (err instanceof GeminiQuotaError) {
          s.queue = [];
          s.queuedIds.clear();
          break;
        }
      } finally {
        s.runningId = null;
      }
    }
  } finally {
    s.runningId = null;
    draining = false;
  }
}

export function queueFolderSummaries(
  folderIds: string[],
  opts: { generatedBy: string; parentId: string; force?: boolean }
): { queued: number; alreadyQueued: number } {
  const s = getQueueState();
  if (!s.runningId && s.queue.length === 0) {
    s.doneInRun = 0;
    s.failedInRun = 0;
    s.lastError = null;
  }

  let queued = 0;
  let alreadyQueued = 0;

  for (const folderId of folderIds) {
    if (!folderId) continue;
    if (!opts.force && getLessonSummary(folderId)) {
      continue;
    }
    if (s.runningId === folderId || s.queuedIds.has(folderId)) {
      alreadyQueued += 1;
      continue;
    }
    s.queue.push({
      folderId,
      generatedBy: opts.generatedBy,
      parentId: opts.parentId,
    });
    s.queuedIds.add(folderId);
    queued += 1;
  }

  if (queued > 0) {
    void drain();
  }

  return { queued, alreadyQueued };
}

export function summarizeBulkStatus(lessons: EligibleSummaryLesson[]): BulkSummaryStatus {
  const s = getQueueState();
  const groupMap = new Map<SummaryKind, SubjectSummaryCoverage>();

  let total = 0;
  let ready = 0;
  let missingEligible = 0;
  let pending = 0;

  for (const l of lessons) {
    total += 1;
    const isPend = !l.hasSummary && isSummaryPending(l.id);
    if (l.hasSummary) ready += 1;
    else if (l.hasEnoughContext && !isPend) missingEligible += 1;
    if (isPend) pending += 1;

    let entry = groupMap.get(l.kind);
    if (!entry) {
      entry = {
        kind: l.kind,
        label: SUMMARY_KIND_LABELS[l.kind].subject,
        total: 0,
        ready: 0,
        missingEligible: 0,
        pending: 0,
      };
      groupMap.set(l.kind, entry);
    }
    entry.total += 1;
    if (l.hasSummary) entry.ready += 1;
    else if (l.hasEnoughContext && !isPend) entry.missingEligible += 1;
    if (isPend) entry.pending += 1;
  }

  const bySubject = KIND_ORDER.map((k) => groupMap.get(k)).filter(
    (x): x is SubjectSummaryCoverage => Boolean(x && x.total > 0)
  );

  return {
    total,
    ready,
    missingEligible,
    pending,
    running: Boolean(s.runningId) || s.queue.length > 0,
    doneInRun: s.doneInRun,
    failedInRun: s.failedInRun,
    lastError: s.lastError,
    bySubject,
  };
}
