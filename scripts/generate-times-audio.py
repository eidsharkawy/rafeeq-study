#!/usr/bin/env python3
"""Generate Arabic MP3 clips for every times-table fact (2x1 through 12x12).

Uses Microsoft Edge neural TTS (ar-EG-SalmaNeural). Phrases match factSpeech()
in src/lib/times-content.ts, e.g. "اتنين في تلاتة بـ ستة".
"""

from __future__ import annotations

import argparse
import asyncio
import shutil
import subprocess
import sys
from pathlib import Path

VOICE = "ar-EG-SalmaNeural"
RATE = "-10%"
TABLE_MIN, TABLE_MAX, MULTIPLIER_MAX = 2, 12, 12

ONES = [
    "صفر",
    "واحد",
    "اتنين",
    "تلاتة",
    "اربعة",
    "خمسة",
    "ستة",
    "سبعة",
    "تمانية",
    "تسعة",
    "عشرة",
    "حداشر",
    "اتناشر",
]
TENS = {
    20: "عشرين",
    30: "تلاتين",
    40: "اربعين",
    50: "خمسين",
    60: "ستين",
    70: "سبعين",
    80: "تمانين",
    90: "تسعين",
}
TEENS = {
    13: "تلتاشر",
    14: "اربعتاشر",
    15: "خمستاشر",
    16: "ستاشر",
    17: "سبعتاشر",
    18: "تمنتاشر",
    19: "تسعتاشر",
}


def arabic_number_words(n: int) -> str:
    if n <= 12:
        return ONES[n]
    if n < 20:
        return TEENS[n]
    if n < 100:
        tens = (n // 10) * 10
        unit = n % 10
        return TENS[tens] if unit == 0 else f"{ONES[unit]} و{TENS[tens]}"
    if n == 100:
        return "مية"
    if n < 200:
        return f"مية و{arabic_number_words(n - 100)}"
    return str(n)


def fact_speech(a: int, b: int) -> str:
    return f"{arabic_number_words(a)} في {arabic_number_words(b)} بـ {arabic_number_words(a * b)}"


def all_facts() -> list[tuple[int, int, str]]:
    out: list[tuple[int, int, str]] = []
    for a in range(TABLE_MIN, TABLE_MAX + 1):
        for b in range(1, MULTIPLIER_MAX + 1):
            out.append((a, b, fact_speech(a, b)))
    return out



def trim_silence(src: Path, dest: Path) -> None:
    """Trim leading/trailing silence only (reverse method), keep mid-phrase pauses."""
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src),
        "-af",
        "silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.08:detection=peak,"
        "areverse,"
        "silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.15:detection=peak,"
        "areverse",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "48k",
        "-ac",
        "1",
        "-ar",
        "24000",
        str(dest),
    ]
    subprocess.run(cmd, check=True, capture_output=True)


async def synthesize_one(a: int, b: int, text: str, dest: Path, sem: asyncio.Semaphore) -> None:
    import edge_tts

    async with sem:
        last_err: Exception | None = None
        for attempt in range(1, 5):
            try:
                communicate = edge_tts.Communicate(text, VOICE, rate=RATE)
                await communicate.save(str(dest))
                if dest.stat().st_size < 800:
                    raise RuntimeError(f"clip too small: {dest} ({dest.stat().st_size} bytes)")
                print(f"ok {dest.name} ({text})", flush=True)
                return
            except Exception as err:  # noqa: BLE001
                last_err = err
                print(f"retry {attempt} {dest.name}: {err}", flush=True)
                await asyncio.sleep(0.8 * attempt)
        raise RuntimeError(f"failed {dest.name}: {last_err}")


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "public" / "audio" / "times",
    )
    parser.add_argument("--concurrency", type=int, default=6)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    facts = all_facts()
    manifest = args.out / "manifest.tsv"
    with manifest.open("w", encoding="utf-8") as fh:
        fh.write("file\tphrase\n")
        for a, b, text in facts:
            fh.write(f"{a}x{b}.mp3\t{text}\n")

    sem = asyncio.Semaphore(args.concurrency)
    tasks = [
        synthesize_one(a, b, text, args.out / f"{a}x{b}.mp3", sem) for a, b, text in facts
    ]
    results = await asyncio.gather(*tasks, return_exceptions=True)
    failed = [r for r in results if isinstance(r, Exception)]
    if failed:
        print(f"FAILED {len(failed)} clips", file=sys.stderr)
        for r in failed:
            print(r, file=sys.stderr)
        return 1
    if shutil.which("ffmpeg"):
        tmp = args.out / ".trim-tmp"
        tmp.mkdir(exist_ok=True)
        try:
            for a, b, _text in facts:
                name = f"{a}x{b}.mp3"
                trim_silence(args.out / name, tmp / name)
            for a, b, _text in facts:
                name = f"{a}x{b}.mp3"
                (tmp / name).replace(args.out / name)
            print(f"trimmed {len(facts)} clips", flush=True)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    else:
        print("ffmpeg not found; left untrimmed trailing silence", flush=True)
    print(f"generated {len(facts)} clips in {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
