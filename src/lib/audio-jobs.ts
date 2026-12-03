import crypto from "node:crypto";
import { GeminiQuotaError } from "./gemini";

/**
 * In-process background jobs for AI audio generation. Jobs live in memory: if pm2 restarts
 * mid-generation the job disappears and the client is told to retry (GET returns 404).
 */
export type AudioJobStatus = "running" | "done" | "error";
export type MediaJobKind = "audio" | "video";

export interface JobContext {
  /** Report a progress stage (shown to the parent while polling). */
  setStage: (stage: string) => void;
  /** Aborted when the job times out, so long steps (ffmpeg) can stop early. */
  signal: AbortSignal;
}

export interface AudioJob {
  id: string;
  parentId: string;
  folderId: string;
  kind: MediaJobKind;
  stage?: string;
  status: AudioJobStatus;
  mediaId?: string;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

declare global {
  var __rafeeqAudioJobs: Map<string, AudioJob> | undefined;
}

const JOB_TTL_MS = 30 * 60 * 1000;
const JOB_TIMEOUT_MS = 6 * 60 * 1000;
const MAX_RUNNING_JOBS = 3;

function jobs(): Map<string, AudioJob> {
  if (!globalThis.__rafeeqAudioJobs) globalThis.__rafeeqAudioJobs = new Map();
  return globalThis.__rafeeqAudioJobs;
}

function prune() {
  const now = Date.now();
  for (const [id, job] of jobs()) {
    if (job.status !== "running" && job.finishedAt && now - job.finishedAt > JOB_TTL_MS) {
      jobs().delete(id);
    }
  }
}

export function getAudioJob(id: string): AudioJob | null {
  prune();
  return jobs().get(id) || null;
}

export function findActiveJobForFolder(folderId: string, kind: MediaJobKind = "audio"): AudioJob | null {
  for (const job of jobs().values()) {
    if (job.folderId === folderId && job.kind === kind && job.status === "running") return job;
  }
  return null;
}

export function countRunningJobs(kind?: MediaJobKind): number {
  let n = 0;
  for (const job of jobs().values()) if (job.status === "running" && (!kind || job.kind === kind)) n++;
  return n;
}

export function startAudioJob(input: {
  parentId: string;
  parentRole: string;
  folderId: string;
  kind?: MediaJobKind;
  timeoutMs?: number;
  /** Extra cap for this kind of job (e.g. CPU-heavy video renders). */
  maxRunningOfKind?: number;
  run: (ctx: JobContext) => Promise<string>;
}): AudioJob {
  prune();
  const kind = input.kind || "audio";
  const job: AudioJob = {
    id: crypto.randomUUID(),
    parentId: input.parentId,
    folderId: input.folderId,
    kind,
    status: "running",
    startedAt: Date.now(),
  };

  if (
    countRunningJobs() >= MAX_RUNNING_JOBS ||
    (input.maxRunningOfKind !== undefined && countRunningJobs(kind) >= input.maxRunningOfKind)
  ) {
    job.status = "error";
    job.error = "السيرفر مشغول بتوليد شروحات أخرى الآن. حاول بعد دقيقة.";
    job.finishedAt = Date.now();
    jobs().set(job.id, job);
    return job;
  }

  jobs().set(job.id, job);

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("استغرق التوليد وقتاً أطول من المتوقع. حاول مرة أخرى."));
    }, input.timeoutMs || JOB_TIMEOUT_MS);
  });
  const ctx: JobContext = {
    setStage: (stage) => {
      if (job.status === "running") job.stage = stage;
    },
    signal: controller.signal,
  };

  Promise.race([input.run(ctx), timeout])
    .then((mediaId) => {
      job.status = "done";
      job.mediaId = mediaId;
    })
    .catch((err: unknown) => {
      job.status = "error";
      job.error =
        err instanceof GeminiQuotaError || err instanceof Error
          ? err.message
          : "تعذر توليد الشرح الصوتي بالذكاء الاصطناعي";
      console.error(`${kind} job failed:`, job.error);
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
      job.finishedAt = Date.now();
    });

  return job;
}
