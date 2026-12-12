#!/usr/bin/env python3
"""
Batch-pregenerate summary audio through the local VoiceTut-TTS server.

Input: a JSON file exported from Rafiq, either a list or {"items": [...]},
each item carrying an id and speakable Arabic text, e.g.:

    [
      {"id": "folder-123", "text": "النهارده هنتعلم ..."},
      {"folder_id": "folder-456", "text": "...", "speaker": "Yara"}
    ]

Accepted id keys: id / folder_id / folderId. Accepted text keys:
text / speech_text / script / content. Optional per-item speaker / speed.

Output: one <id>.mp3 per summary in --out-dir plus a JSON report
(default <out-dir>/report.json) listing successes and failures.

A failed item stays failed — this script NEVER substitutes Edge/OpenAI or
any other voice, so a green report means every file is really VoiceTut.
Exit code: 0 = all ok, 1 = some items failed, 2 = server/input unusable.

Examples (laptop):
    set VOICETUT_TTS_TOKEN=<same token as the server>
    C:\\Users\\Administrator\\.venvs\\voicetut\\Scripts\\python.exe batch_pregenerate.py ^
        --input summaries.json --out-dir D:\\voicetut-audio --speaker Ahmed
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

DEFAULT_SERVER = os.environ.get("VOICETUT_TTS_URL", "").strip() or "http://127.0.0.1:8765"
MIN_AUDIO_BYTES = 400


def load_items(path: Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        for key in ("items", "summaries", "data"):
            if isinstance(data.get(key), list):
                data = data[key]
                break
    if not isinstance(data, list):
        raise ValueError("input JSON must be a list or an object with an 'items' list")
    items: list[dict] = []
    for i, raw in enumerate(data):
        if not isinstance(raw, dict):
            raise ValueError(f"item #{i} is not an object")
        item_id = raw.get("id") or raw.get("folder_id") or raw.get("folderId")
        text = raw.get("text") or raw.get("speech_text") or raw.get("script") or raw.get("content")
        if not item_id:
            raise ValueError(f"item #{i} has no id/folder_id")
        if not text or not str(text).strip():
            raise ValueError(f"item {item_id} has no text")
        items.append(
            {
                "id": str(item_id),
                "text": clean_text(str(text)),
                "speaker": raw.get("speaker"),
                "speed": raw.get("speed"),
            }
        )
    return items


def clean_text(text: str) -> str:
    # Light markdown cleanup only; the export should already be speakable.
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    text = text.replace("`", "")
    text = re.sub(r"(?m)^#{1,6}\s+", "", text)
    return text.strip()


def safe_file_name(item_id: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9_-]", "_", item_id).strip("_") or "summary"
    return f"{safe}.mp3"


def http_json(url: str, token: str, timeout: float) -> dict:
    req = urllib.request.Request(url, method="GET")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode("utf-8"))


def synthesize(server: str, token: str, text: str, speaker: str, speed: float, timeout: float) -> bytes:
    body = json.dumps(
        {"text": text, "speaker": speaker, "speed": speed, "format": "mp3"},
        ensure_ascii=False,
    ).encode("utf-8")
    req = urllib.request.Request(f"{server}/v1/tts", data=body, method="POST")
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=timeout) as res:
        content_type = (res.headers.get("Content-Type") or "").lower()
        audio = res.read()
    if content_type and "audio/mpeg" not in content_type and "audio/mp3" not in content_type:
        raise RuntimeError(f"unexpected content-type: {content_type}")
    if len(audio) < MIN_AUDIO_BYTES:
        raise RuntimeError(f"audio too small ({len(audio)} bytes)")
    return audio


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch-pregenerate VoiceTut summary MP3s")
    parser.add_argument("--input", required=True, help="exported summaries JSON")
    parser.add_argument("--out-dir", required=True, help="folder for <id>.mp3 files")
    parser.add_argument("--server", default=DEFAULT_SERVER, help=f"VoiceTut server base URL (default {DEFAULT_SERVER})")
    parser.add_argument("--speaker", default=os.environ.get("VOICETUT_VOICE_AR", "").strip() or "Ahmed")
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--timeout", type=float, default=300, help="per-item timeout seconds (default 300)")
    parser.add_argument("--report", default="", help="report JSON path (default <out-dir>/report.json)")
    parser.add_argument("--force", action="store_true", help="regenerate even if the MP3 already exists")
    args = parser.parse_args()

    server = args.server.rstrip("/")
    token = os.environ.get("VOICETUT_TTS_TOKEN", "").strip()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    report_path = Path(args.report) if args.report else out_dir / "report.json"

    try:
        items = load_items(Path(args.input))
    except Exception as exc:
        print(f"ERROR: cannot read input: {exc}", file=sys.stderr)
        return 2

    try:
        health = http_json(f"{server}/health", token, timeout=10)
    except Exception as exc:
        print(f"ERROR: VoiceTut server not reachable at {server}: {exc}", file=sys.stderr)
        print("Start tools/voicetut-server/server.py first. Nothing was generated.", file=sys.stderr)
        return 2
    if not health.get("ok"):
        print(f"ERROR: VoiceTut server at {server} is not ready: {health}", file=sys.stderr)
        return 2
    print(f"Server OK (gpu={health.get('gpu')}, speakers={', '.join(health.get('speakers') or [])})")
    print(f"{len(items)} summaries -> {out_dir}")

    succeeded: list[dict] = []
    failed: list[dict] = []
    skipped: list[dict] = []
    started = time.time()

    for idx, item in enumerate(items, 1):
        file_name = safe_file_name(item["id"])
        dest = out_dir / file_name
        speaker = item["speaker"] or args.speaker
        speed = float(item["speed"]) if item["speed"] else args.speed
        label = f"[{idx}/{len(items)}] {item['id']} ({speaker}, {len(item['text'])} chars)"
        if dest.exists() and dest.stat().st_size >= MIN_AUDIO_BYTES and not args.force:
            print(f"{label} ... skipped (already exists, use --force to redo)")
            skipped.append({"id": item["id"], "file": file_name, "speaker": speaker})
            continue
        print(f"{label} ...", end=" ", flush=True)
        t0 = time.time()
        try:
            audio = synthesize(server, token, item["text"], speaker, speed, args.timeout)
            tmp = dest.with_suffix(".mp3.part")
            tmp.write_bytes(audio)
            tmp.replace(dest)
            elapsed = round(time.time() - t0, 1)
            print(f"ok ({len(audio)} bytes, {elapsed}s)")
            succeeded.append(
                {"id": item["id"], "file": file_name, "speaker": speaker,
                 "bytes": len(audio), "seconds": elapsed}
            )
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:300] if exc.fp else ""
            print(f"FAILED (HTTP {exc.code}: {detail})")
            failed.append({"id": item["id"], "file": file_name, "speaker": speaker,
                           "error": f"HTTP {exc.code}: {detail}"})
        except Exception as exc:
            print(f"FAILED ({exc})")
            failed.append({"id": item["id"], "file": file_name, "speaker": speaker,
                           "error": str(exc)})

    report = {
        "server": server,
        "total": len(items),
        "succeeded": succeeded,
        "failed": failed,
        "skipped": skipped,
        "elapsed_seconds": round(time.time() - started, 1),
    }
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"\nDone: {len(succeeded)} ok, {len(failed)} failed, {len(skipped)} skipped "
        f"in {report['elapsed_seconds']}s. Report: {report_path}"
    )
    if failed:
        print("Failed ids (NOT replaced with any other voice): "
              + ", ".join(f["id"] for f in failed))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
