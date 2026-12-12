#!/usr/bin/env python3
"""
VoiceTut-TTS HTTP server for Rafiq (Tier 0 Arabic TTS).

Runs on the GPU machine (Abu Hazem's laptop or Colab), loads the
VoiceTut-TTS model once, and serves:

  GET  /health   -> {"ok": true, "gpu": true, "speakers": [...], ...}
  POST /v1/tts   -> MP3 (audio/mpeg), Bearer-token protected

Request JSON: {"text": "...", "speaker": "Ahmed", "speed": 1.0, "format": "mp3"}

Env:
  VOICETUT_MODEL_DIR   local checkpoint dir (default: HF repo mohammedaly22/VoiceTut-TTS)
  VOICETUT_TTS_TOKEN   shared Bearer token; MUST be set before exposing via tunnel
  VOICETUT_HOST        bind host (default 127.0.0.1 — tunnel connects locally)
  VOICETUT_PORT        bind port (default 8765)
  FFMPEG               ffmpeg binary path (default: PATH, then C:\\ffmpeg\\bin\\ffmpeg.exe)

Notes on the real voicetut_tts 0.1.1 API (verified against the installed
package in ~/.venvs/voicetut):
  * VoiceTutTTS.from_pretrained(model_path, device="cuda", dtype="float16")
    — dtype is a *string*, and there is no use_kernels parameter (extra
    kwargs would be forwarded to OmniVoice/transformers, which does not
    accept it), so it is intentionally not passed.
  * synthesize_long(text, output_wav, gap_ms=..., speaker=..., num_step=...,
    guidance_scale=..., speed=...) — generation knobs flow through **kwargs
    into stream()/GenerationParams.
  * Built-in speakers come from <model>/reference_speakers/references.json
    (Ahmed, Yara, ...); list_speakers() returns Speaker objects.
"""

from __future__ import annotations

import asyncio
import hmac
import logging
import os
import shutil
import subprocess
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("voicetut-server")

DEFAULT_MODEL = "mohammedaly22/VoiceTut-TTS"
MODEL_SOURCE = os.environ.get("VOICETUT_MODEL_DIR", "").strip() or DEFAULT_MODEL
TOKEN = os.environ.get("VOICETUT_TTS_TOKEN", "").strip()
HOST = os.environ.get("VOICETUT_HOST", "").strip() or "127.0.0.1"
PORT = int(os.environ.get("VOICETUT_PORT", "").strip() or "8765")

# One GPU: serialize every synthesis. /health never takes this lock, so the
# Rafiq health check stays fast while a long summary is generating.
GPU_LOCK = asyncio.Lock()

_state: dict = {"tts": None, "speakers": [], "gpu": False, "gpu_name": None, "error": None}


def _ffmpeg_bin() -> str:
    configured = os.environ.get("FFMPEG", "").strip()
    if configured:
        return configured
    found = shutil.which("ffmpeg")
    if found:
        return found
    windows_default = r"C:\ffmpeg\bin\ffmpeg.exe"
    if os.path.exists(windows_default):
        return windows_default
    return "ffmpeg"


def _load_model() -> None:
    """Load VoiceTut-TTS once (blocking; called from the lifespan hook)."""
    import torch
    from voicetut_tts import VoiceTutTTS

    _state["gpu"] = bool(torch.cuda.is_available())
    _state["gpu_name"] = torch.cuda.get_device_name(0) if _state["gpu"] else None
    device = "cuda" if _state["gpu"] else "cpu"
    if not _state["gpu"]:
        log.warning("CUDA not available — falling back to CPU (very slow).")

    log.info("Loading VoiceTut-TTS from %s on %s (float16) ...", MODEL_SOURCE, device)
    tts = VoiceTutTTS.from_pretrained(MODEL_SOURCE, device=device, dtype="float16")
    _state["tts"] = tts
    _state["speakers"] = [s.speaker_name for s in tts.list_speakers()]
    log.info("Model ready. Speakers: %s", ", ".join(_state["speakers"]) or "(none)")
    if not TOKEN:
        log.warning(
            "VOICETUT_TTS_TOKEN is not set: /v1/tts is UNAUTHENTICATED. "
            "Set it before exposing this server through a tunnel."
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load in a thread so /health can answer (ok=false) while loading.
    async def _load() -> None:
        try:
            await asyncio.to_thread(_load_model)
        except Exception as exc:  # keep serving /health with the error visible
            _state["error"] = f"{type(exc).__name__}: {exc}"
            log.exception("Model failed to load")

    task = asyncio.create_task(_load())
    yield
    task.cancel()


app = FastAPI(title="VoiceTut-TTS server for Rafiq", lifespan=lifespan)


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    speaker: str = "Ahmed"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    format: Literal["mp3"] = "mp3"


def _check_auth(authorization: Optional[str]) -> None:
    if not TOKEN:
        return  # local-only mode; startup log warns loudly
    expected = f"Bearer {TOKEN}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="invalid or missing Bearer token")


@app.get("/health")
async def health() -> JSONResponse:
    ready = _state["tts"] is not None
    body = {
        "ok": ready,
        "gpu": _state["gpu"],
        "gpu_name": _state["gpu_name"],
        "speakers": _state["speakers"],
        "model_loaded": ready,
        "model": MODEL_SOURCE,
    }
    if _state["error"]:
        body["error"] = _state["error"]
    return JSONResponse(body, status_code=200 if ready else 503)


def _synthesize_mp3(text: str, speaker: str, speed: float) -> bytes:
    """Blocking GPU synthesis + ffmpeg mastering. Runs in a worker thread."""
    tts = _state["tts"]
    with tempfile.TemporaryDirectory(prefix="voicetut-") as tmp:
        wav_path = str(Path(tmp) / "out.wav")
        mp3_path = str(Path(tmp) / "out.mp3")
        tts.synthesize_long(
            text,
            wav_path,
            gap_ms=130,
            speaker=speaker,
            num_step=40,
            guidance_scale=2.2,
            speed=speed,
        )
        proc = subprocess.run(
            [
                _ffmpeg_bin(),
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                wav_path,
                "-vn",
                "-af",
                "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11",
                "-ac",
                "1",
                "-ar",
                "44100",
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "128k",
                mp3_path,
            ],
            capture_output=True,
            text=True,
            timeout=120,
        )
        if proc.returncode != 0 or not os.path.exists(mp3_path):
            raise RuntimeError(f"ffmpeg failed: {(proc.stderr or '').strip()[:300]}")
        return Path(mp3_path).read_bytes()


@app.post("/v1/tts")
async def tts_endpoint(
    req: TtsRequest,
    authorization: Optional[str] = Header(default=None),
) -> Response:
    _check_auth(authorization)
    if _state["tts"] is None:
        raise HTTPException(status_code=503, detail="model is still loading")

    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="text is empty")

    speakers = _state["speakers"]
    speaker = next((s for s in speakers if s.lower() == req.speaker.strip().lower()), None)
    if speakers and speaker is None:
        raise HTTPException(
            status_code=400,
            detail=f"unknown speaker '{req.speaker}'. Available: {', '.join(speakers)}",
        )
    speaker = speaker or req.speaker.strip() or "Ahmed"

    async with GPU_LOCK:
        try:
            mp3 = await asyncio.to_thread(_synthesize_mp3, text, speaker, req.speed)
        except Exception as exc:
            log.exception("Synthesis failed (speaker=%s, chars=%d)", speaker, len(text))
            raise HTTPException(status_code=500, detail=f"synthesis failed: {exc}") from exc

    if len(mp3) < 400:
        raise HTTPException(status_code=500, detail="synthesized audio too small")
    return Response(
        content=mp3,
        media_type="audio/mpeg",
        headers={"X-VoiceTut-Speaker": speaker},
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=HOST, port=PORT)
