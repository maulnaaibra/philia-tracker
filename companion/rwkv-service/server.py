"""Philia RWKV Scheduler Service.

Layanan lokal (HTTP) yang menjalankan model RWKV scheduling Anki/Fushi:

- Basis kode inferensi: `qt/aqt/rwkv_inference/` dari JSchoreels/anki @ 6cb16460
  (Anki RWKV, AGPL-3.0-or-later) — lihat `rwkv_inference/`.
- Bobot: `RWKV_trained_on_5000_10000.pth` (2.762.884 parameter), AGPL.
  Tidak ikut di repo; unduh lewat `fetch_model.ps1` / `fetch_model.sh`.

Endpoint (JSON):
  GET  /health
      -> { ok, model, users }
  POST /sync   { "userId": "...", "rows": [<review row>...] }
      Replay ulang seluruh riwayat review milik user (urut waktu).
  POST /query  { "userId": "...", "rows": [<query row>...] }
      -> { "scores": [0.83, ...] }  # peluang ingat (R) per kartu

Row review:
  card_id, note_id, deck_id, preset_id : int
  day_offset                           : int   (hari sejak review pertama user)
  elapsed_days, elapsed_seconds        : int
  duration                             : float (detik menjawab)
  state                                : int   (0 new, 1 learning, 2 review, 3 relearning)
  rating                               : int   (1..4)

Row query: sama, tapi rating/duration diabaikan dan elapsed_* diisi interval
sekarang. Skor dipakai untuk mengurutkan antrean (mirip RWKV-Instant).

Jalankan:  python server.py [--port 42510]
"""

from __future__ import annotations

import argparse
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / "model" / "RWKV_trained_on_5000_10000.pth"

REQUIRED_FIELDS = (
    "card_id",
    "note_id",
    "deck_id",
    "preset_id",
    "day_offset",
    "elapsed_days",
    "elapsed_seconds",
    "duration",
    "state",
    "rating",
)

_process = None
_torch = None
_users: dict[str, dict[str, Any]] = {}
_lock = threading.Lock()
_load_error: str | None = None


def _load_model() -> None:
    global _process, _torch, _load_error
    if _process is not None or _load_error is not None:
        return
    try:
        sys.path.insert(0, str(ROOT))
        import torch  # noqa: PLC0415
        from rwkv_inference.process import RwkvInferenceProcess  # noqa: PLC0415

        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                f"Bobot belum ada: {MODEL_PATH}. Jalankan fetch_model.ps1"
            )
        _torch = torch
        _process = RwkvInferenceProcess(
            model_path=MODEL_PATH,
            device=torch.device("cpu"),
            dtype=torch.float32,
        )
    except Exception as exc:  # pragma: no cover - diagnostik
        _load_error = f"{type(exc).__name__}: {exc}"


def _new_process():
    from rwkv_inference.process import RwkvInferenceProcess  # noqa: PLC0415

    return RwkvInferenceProcess(
        model_path=MODEL_PATH,
        device=_torch.device("cpu"),
        dtype=_torch.float32,
    )


def _row_to_dict(row: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in REQUIRED_FIELDS:
        if key not in row:
            raise ValueError(f"Field wajib tidak ada: {key}")
        out[key] = row[key]
    return out


def _signature(rows: list[dict[str, Any]]) -> tuple:
    if not rows:
        return (0, None)
    last = rows[-1]
    return (
        len(rows),
        last.get("card_id"),
        last.get("day_offset"),
        last.get("elapsed_days"),
        last.get("rating"),
        last.get("state"),
    )


def _sync(user_id: str, rows: list[dict[str, Any]]) -> int:
    with _lock:
        entry = _users.get(user_id)
        sig = _signature(rows)
        if entry and entry["signature"] == sig:
            return len(entry["rows"])
        proc = _new_process()
        for row in rows:
            proc.process_row(_row_to_dict(row))
        _users[user_id] = {"proc": proc, "rows": rows, "signature": sig}
        return len(rows)


def _query(user_id: str, rows: list[dict[str, Any]]) -> list[float]:
    with _lock:
        entry = _users.get(user_id)
        if not entry:
            return [0.9 for _ in rows]
        proc = entry["proc"]
        prepared = [_row_to_dict(row) for row in rows]
        scores = proc.imm_predict_many(prepared)
        return [float(score) for score in scores]


class Handler(BaseHTTPRequestHandler):
    server_version = "PhiliaRWKV/0.1"

    def log_message(self, fmt: str, *args: Any) -> None:  # noqa: A003
        pass

    def _cors(self) -> None:
        origin = self.headers.get("Origin") or "*"
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            self.headers.get("Access-Control-Request-Headers")
            or "Content-Type, X-Philia-User",
        )
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def _json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self._cors()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?")[0] != "/health":
            self._json(404, {"error": "not found"})
            return
        _load_model()
        self._json(
            200,
            {
                "ok": _process is not None,
                "model": str(MODEL_PATH.name),
                "modelPresent": MODEL_PATH.exists(),
                "error": _load_error,
                "users": len(_users),
            },
        )

    def do_POST(self) -> None:  # noqa: N802
        path = self.path.split("?")[0]
        if path not in ("/sync", "/query"):
            self._json(404, {"error": "not found"})
            return

        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 8 * 1024 * 1024:
            self._json(400, {"error": "body kosong / terlalu besar"})
            return

        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception as exc:
            self._json(400, {"error": f"JSON tidak valid: {exc}"})
            return

        _load_model()
        if _process is None:
            self._json(
                503,
                {
                    "error": "Model RWKV belum siap",
                    "detail": _load_error,
                },
            )
            return

        user_id = str(payload.get("userId") or "").strip()
        rows = payload.get("rows")
        if not user_id or not isinstance(rows, list):
            self._json(400, {"error": "userId / rows tidak lengkap"})
            return

        try:
            if path == "/sync":
                count = _sync(user_id, rows)
                self._json(200, {"ok": True, "rows": count})
            else:
                scores = _query(user_id, rows)
                self._json(200, {"ok": True, "scores": scores})
        except Exception as exc:  # pragma: no cover - diagnostik
            import traceback

            traceback.print_exc()
            self._json(500, {"error": f"{type(exc).__name__}: {exc}"})


def main() -> None:
    parser = argparse.ArgumentParser(description="Philia RWKV scheduler service")
    parser.add_argument("--port", type=int, default=42510)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    _load_model()
    if _process is None:
        print(f"[philia-rwkv] model belum siap: {_load_error}")
    else:
        print(f"[philia-rwkv] model siap: {MODEL_PATH.name}")

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"[philia-rwkv] listening on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
