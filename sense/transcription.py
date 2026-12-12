"""Transcribe audio and video files through the MLX worker."""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

import httpx


class ParakeetUnavailable(Exception):
    pass


def transcribe_url() -> str:
    explicit = os.environ.get("SENSE_MLX_TRANSCRIBE_URL")
    if explicit:
        return explicit
    origin = os.environ.get("SENSE_MLX_URL", "http://127.0.0.1:8787").rstrip("/")
    parsed = urlparse(origin)
    if parsed.scheme and parsed.netloc:
        origin = f"{parsed.scheme}://{parsed.netloc}"
    return f"{origin}/v1/audio/transcriptions"


async def parakeet_text(
    path: Path,
    *,
    start_s: float | None = None,
    end_s: float | None = None,
    timeout: float = 120,
) -> str:
    payload: dict[str, object] = {
        "path": str(path),
        "model": os.environ.get("SENSE_ASR_MODEL", "parakeet"),
    }
    if start_s is not None:
        payload["start_s"] = start_s
    if end_s is not None:
        payload["end_s"] = end_s
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(transcribe_url(), json=payload)
    except httpx.HTTPError as error:
        raise ParakeetUnavailable from error
    if response.status_code >= 400:
        raise ParakeetUnavailable
    try:
        data = response.json()
    except ValueError as error:
        raise ParakeetUnavailable from error
    if not isinstance(data, dict):
        raise ParakeetUnavailable
    text = data.get("text") or data.get("transcript") or ""
    if not isinstance(text, str):
        raise ParakeetUnavailable
    return spoken_text(text)[:4000]


def spoken_text(raw: str) -> str:
    """Return a transcript. An MLX ``AlignedResult`` repr is not command text."""
    body = raw.lstrip()
    if not body.startswith("AlignedResult("):
        return raw
    parsed = _aligned_field(body)
    return parsed


def _aligned_field(raw: str) -> str:
    for quote in ("'", '"'):
        marker = f"text={quote}"
        start = raw.find(marker)
        if start < 0:
            continue
        index = start + len(marker)
        chars: list[str] = []
        while index < len(raw):
            char = raw[index]
            if char == "\\" and index + 1 < len(raw):
                chars.append(raw[index + 1])
                index += 2
                continue
            if char == quote:
                return "".join(chars).strip()
            chars.append(char)
            index += 1
    return ""
