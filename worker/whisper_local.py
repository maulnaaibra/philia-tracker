#!/usr/bin/env python3
"""Local faster-whisper transcription with word-level timestamps (CPU int8).
Prints one JSON object to stdout for worker/server.mjs.
"""
import json
import os
import sys

from faster_whisper import WhisperModel


def main() -> int:
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "error": "audio path missing"}))
        return 1

    audio_path = sys.argv[1]
    lang = sys.argv[2].strip().lower()[:2] if len(sys.argv) >= 3 else ""
    if lang not in ("ja", "en"):
        lang = None

    model_size = (os.environ.get("WHISPER_MODEL") or "small").strip() or "small"
    model_dir = (os.environ.get("WHISPER_MODEL_DIR") or "/data/whisper-models").strip()
    os.makedirs(model_dir, exist_ok=True)
    cpu_threads = max(1, min(4, int(os.environ.get("WHISPER_THREADS") or "3")))

    model = WhisperModel(
        model_size,
        device="cpu",
        compute_type="int8",
        cpu_threads=cpu_threads,
        download_root=model_dir,
    )
    segments_iter, info = model.transcribe(
        audio_path,
        language=lang,
        word_timestamps=True,
        vad_filter=True,
        beam_size=1,
    )

    segments = []
    for seg in segments_iter:
        text = (seg.text or "").strip()
        if not text:
            continue
        words = []
        for w in getattr(seg, "words", None) or []:
            wt = (getattr(w, "word", "") or "").strip()
            if not wt:
                continue
            words.append(
                {
                    "word": wt,
                    "start": float(getattr(w, "start", seg.start) or 0.0),
                    "end": float(getattr(w, "end", seg.end) or 0.0),
                }
            )
        segments.append(
            {
                "start": float(seg.start or 0.0),
                "end": float(seg.end or 0.0),
                "text": text,
                "words": words,
            }
        )

    out = {
        "ok": True,
        "duration": float(getattr(info, "duration", 0.0) or 0.0),
        "language": str(getattr(info, "language", lang or "") or ""),
        "segments": segments,
    }
    sys.stdout.write(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        sys.stdout.write(json.dumps({"ok": False, "error": str(exc)[:240]}))
        raise SystemExit(1)
