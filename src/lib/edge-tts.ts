import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeEdgeRate } from "./summary-audio-core";

export { normalizeEdgeRate };

const EDGE_LIB_DIR = "/opt/rafeeq-tools/edge-lib";
const PROBE_MISSING_TTL_MS = 5 * 60 * 1000;

declare global {
  var __rafeeqEdgeTtsProbe: { bin: string | null; checkedAt: number } | undefined;
}

function pythonEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  const lib = process.env.EDGE_TTS_LIB || EDGE_LIB_DIR;
  if (fs.existsSync(lib)) {
    env.PYTHONPATH = env.PYTHONPATH ? `${lib}${path.delimiter}${env.PYTHONPATH}` : lib;
  }
  return env;
}

function candidatePythonBins(): string[] {
  const list: string[] = [];
  if (process.env.EDGE_TTS_PYTHON) {
    list.push(process.env.EDGE_TTS_PYTHON);
  }
  if (process.platform === "win32") {
    list.push("python", "python3");
  } else {
    list.push("python3", "python");
  }
  return Array.from(new Set(list));
}

function runCommand(
  cmd: string,
  args: string[],
  timeoutMs: number,
  env: NodeJS.ProcessEnv
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true, env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      reject(new Error(`${path.basename(cmd)} timed out`));
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      stdout += String(d).slice(0, 2000);
    });
    child.stderr.on("data", (d) => {
      stderr += String(d).slice(0, 2000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

async function probeEdgePython(): Promise<string | null> {
  const cached = globalThis.__rafeeqEdgeTtsProbe;
  if (cached) {
    if (cached.bin) return cached.bin;
    if (Date.now() - cached.checkedAt < PROBE_MISSING_TTL_MS) return null;
  }

  const env = pythonEnv();
  for (const cmd of candidatePythonBins()) {
    try {
      const res = await runCommand(cmd, ["-c", "import edge_tts"], 3000, env);
      if (res.code === 0) {
        globalThis.__rafeeqEdgeTtsProbe = { bin: cmd, checkedAt: Date.now() };
        return cmd;
      }
    } catch {
      // Try next candidate
    }
  }

  globalThis.__rafeeqEdgeTtsProbe = { bin: null, checkedAt: Date.now() };
  return null;
}

const SYNTH_ONE_PY = `
import asyncio, os, sys
import edge_tts

async def main():
    text, voice, rate, out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
    err = None
    for attempt in range(1, 3):
        try:
            await edge_tts.Communicate(text, voice, rate=rate).save(out)
            if os.path.exists(out) and os.path.getsize(out) >= 400:
                return
            raise RuntimeError("clip too small")
        except Exception as e:
            err = e
            await asyncio.sleep(0.4 * attempt)
    print(str(err), file=sys.stderr)
    sys.exit(1)

asyncio.run(main())
`;

export async function synthesizeWithEdgeTts(opts: {
  text: string;
  voice: string;
  rate: string;
  timeoutMs?: number;
}): Promise<Buffer | null> {
  const py = await probeEdgePython();
  if (!py) return null;

  const outPath = path.join(
    os.tmpdir(),
    `rafeeq-tts-${crypto.randomBytes(8).toString("hex")}.mp3`
  );
  try {
    const res = await runCommand(
      py,
      ["-c", SYNTH_ONE_PY, opts.text, opts.voice, normalizeEdgeRate(opts.rate), outPath],
      opts.timeoutMs ?? 9000,
      pythonEnv()
    );
    if (res.code !== 0) {
      if (res.stderr.includes("ModuleNotFoundError")) {
        globalThis.__rafeeqEdgeTtsProbe = undefined;
      }
      return null;
    }
    if (!fs.existsSync(outPath)) return null;
    const buf = fs.readFileSync(outPath);
    return buf.length >= 400 ? buf : null;
  } catch {
    return null;
  } finally {
    try {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch {
      // ignore cleanup failure
    }
  }
}
